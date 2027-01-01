use std::time::{Duration, Instant};

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum Button {
    #[default]
    Clear,
    Chord,
    Modifier,
    Action(&'static str),
    Other,
}

// Require neutral after attachment, switching windows, disconnection and opening.
// A held confirm must never activate a new control or a new panel.
#[derive(Default)]
pub struct Controller {
    source: Option<(usize, u32)>,
    armed: bool,
    chord: Option<Instant>,
}

impl Controller {
    pub fn poll(
        &mut self,
        source: (usize, u32),
        button: Button,
        now: Instant,
    ) -> Option<&'static str> {
        if self.source != Some(source) {
            *self = Self {
                source: Some(source),
                ..Self::default()
            };
        }
        if button == Button::Clear {
            self.chord = None;
            self.armed = true;
            return None;
        }
        if !self.armed {
            return None;
        }
        if button == Button::Chord {
            let started = *self.chord.get_or_insert(now);
            if now.duration_since(started) < Duration::from_millis(750) {
                return None;
            }
            self.armed = false;
            return Some("toggle");
        }
        self.chord = None;
        if button == Button::Modifier {
            return None;
        }
        self.armed = false;
        match button {
            Button::Action(action) => Some(action),
            _ => None,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn neutral_is_required_across_focus_changes_and_holds_do_not_repeat() {
        let mut pad = Controller::default();
        let now = Instant::now();
        let start = (10, 0);
        let later = now + Duration::from_secs(1);
        let ok = Button::Action("primary");
        assert_eq!(pad.poll(start, ok, now), None);
        assert_eq!(pad.poll(start, Button::Clear, now), None);
        assert_eq!(pad.poll(start, Button::Modifier, now), None);
        assert_eq!(pad.poll(start, Button::Chord, now), None);
        assert_eq!(pad.poll(start, Button::Chord, later), Some("toggle"));
        assert_eq!(pad.poll(start, Button::Chord, later), None);
        assert_eq!(pad.poll((11, 0), ok, later), None);
        assert_eq!(pad.poll((11, 0), Button::Clear, later), None);
        assert_eq!(pad.poll((11, 0), ok, later), Some("primary"));
        assert_eq!(pad.poll((11, 0), ok, later), None);
        assert_eq!(pad.poll((11, 1), ok, later), None);
        assert_eq!(pad.poll((11, 1), Button::Other, later), None);
    }
}
