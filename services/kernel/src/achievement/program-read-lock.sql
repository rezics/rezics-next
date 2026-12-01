-- unbound: single definition policy lock shared by evidence acknowledgements.
SELECT singleton FROM achievement.program WHERE singleton FOR SHARE;
