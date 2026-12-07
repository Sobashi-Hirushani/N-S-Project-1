# Upload limits and staging decision

**No-go for enabling or advertising 25 MB or 100 MB for now.** The public cap is still 2 MB. A private staging deployment and representative files are required before changing the flag.

## Local measurements

Each fixture was a valid container sized to the exact boundary with one metric and padding or unused content. These runs measured a single parser job in a fresh process. They did not measure Hostinger proxy limits, concurrent load, or real customer files.

| File | Size | Result | Wall seconds | CPU seconds | Peak RSS MiB |
| --- | ---: | --- | ---: | ---: | ---: |
| CSV | 2 MB | Accepted | 0.64 | 0.71 | 112 |
| XLSX | 2 MB | Accepted | 0.54 | 0.57 | 99 |
| PDF | 2 MB | Accepted | 0.87 | 0.96 | 120 |
| CSV | 5 MB | Accepted | 0.73 | 0.82 | 112 |
| XLSX | 5 MB | Accepted | 0.51 | 0.53 | 96 |
| PDF | 5 MB | Accepted | 1.98 | 2.07 | 126 |
| CSV | 25 MB | Accepted | 1.76 | 1.96 | 124 |
| XLSX | 25 MB | Accepted | 0.57 | 0.59 | 96 |
| PDF | 25 MB | Rejected | 9.69 | 9.82 | 130 |
| CSV | 100 MB | Accepted | 5.30 | 5.72 | 132 |
| XLSX | 100 MB | Accepted | 0.57 | 0.59 | 99 |
| PDF | 100 MB | Rejected | 9.87 | 9.90 | 123 |

The larger padded PDF variants did not complete within the parser’s safety limits. CSV and XLSX results only show that those particular fixtures can be parsed. The workbook parser caps the XML it expands, and the PDF importer caps disk reads and pages, so archive size alone does not establish support.

## Reproduce and sign off

Place fixtures at `2mb.csv`, `5mb.xlsx`, `25mb.pdf` and the equivalent names for all twelve combinations. Run `node scripts/benchmark-uploads.mjs /path/to/fixtures`. The output contains bytes, acceptance, wall time, CPU time, and peak resident memory for each file.

Repeat through the actual authenticated route behind Hostinger's HTTPS proxy. Record request-size and timeout behavior, upload plus parse duration, server memory and CPU under overlap, temporary-disk cleanup, and response times for an unrelated signed-in request during imports. Keep the flag off until representative inputs for that tier pass while the app remains responsive.
