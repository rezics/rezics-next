# How sensitive are the growth checks?

[Current contract](../../../services/kernel/performance-contract.md)

The [Kernel contract](../../../services/kernel/performance-contract.md) and
[metric settings](../../../services/kernel/test/support/growth-uncertainty.ts) use the full-coverage
row and block allowances from this experiment. Statement counts are exact. The question is
how much drift the settings can hide when the fixture grows.

## Sample

At revision `e688bfc40704aba4c2116290d4f1fe5a34510ab0` the calibration repeated the same
40-file sample five times. Thirty-eight files produced profiles with 345 check lines. The wider
coverage sample selected 226 files, of which 201 produced profiles with 528 lines. Interpret
the coverage rates only over observed data. They do not qualify unmeasured checks or a new
database configuration.

## Method

| Step | Rule |
| --- | --- |
| Reference | Per check and scale, median of the run medians. |
| Noise need | max(absolute run-median deviation, half the within-run range). |
| Fit | Search relative E from 0% to 100% in 1% steps; choose the least average max(absolute E, relative E × reference) covering the requested share of calibration points. |
| Held-out | Leave out each check run, refit E, and measure covered points. |
| Coverage run | Classify each coverage profile separately under both calibrated E values. |

## Held-out coverage

| Metric | Requested coverage | Absolute E | Relative E | Exact | Held-out coverage |
| --- | ---: | ---: | ---: | :---: | ---: |
| rows | 100% | 22 | 0% | no | 100% |
| rows | 99% | 22 | 0% | no | 100% |
| blocks | 100% | 9 | 3% | no | 100% |
| blocks | 99% | 8.5 | 3% | no | 98.667% |
| statements | 100% | 0 | 0% | yes | 100% |
| statements | 99% | 0 | 0% | yes | 100% |

## Detectable slope

For a constant bound with a base of nine rows, scales 1, 8 and 64 detect about 0.698 extra
rows visited per input row. The five scales 1, 4, 16, 64 and 256 lower this to about 0.173.
For a base of 73 blocks the corresponding slopes are 0.286 and 0.071. Extend the sample
or inspect the access path if the suspected scan falls below the measured sensitivity.
Keep indexed depth changes separate from repeated-run noise.
