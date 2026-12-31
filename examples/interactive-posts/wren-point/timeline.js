const watches = {
  dusk: [
    'A red sail approaching the lighthouse at dusk.',
    'At dusk Mara saw a sail the color of rust. The last ferry had crossed an hour ago.',
  ],
  evening: [
    'Light from the tower sweeps over the boat just beyond the reef.',
    'The radio crackled. “Lightkeeper, our chart ends at the reef.” Mara swung the beam south.',
  ],
  midnight: [
    'The boat passes between the reef and the point under a full moon.',
    'At high water the sail slipped through the gap. One lantern blinked three times. Mara answered.',
  ],
  morning: [
    'The sailboat lies safely beside Wren Point in the morning sun.',
    'By dawn the boat lay safe below the steps. On deck a small girl drew the lighthouse onto a blank chart.',
  ],
};

function showWatch() {
  const selected = document.querySelector('input:checked').value;
  const [description, entry] = watches[selected];
  document.body.dataset.watch = selected;
  document.querySelector('svg').setAttribute('aria-label', description);
  document.querySelector('p').textContent = entry;
}

document.querySelector('fieldset').addEventListener('change', showWatch);
showWatch();
