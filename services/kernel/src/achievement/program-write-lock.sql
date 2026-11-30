-- unbound: single definition policy lock for operator state changes.
SELECT singleton FROM achievement.program WHERE singleton FOR UPDATE;
