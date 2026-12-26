# Turn written money into numbers

> Part of a set of thirty-six small tools for spreadsheet files: https://mr-noor-aldeen.github.io/csv-tools/

An export with an amount column that reads like this:

```
$1,240.50
1.240,50 €
(500)
12%
1 234,50
n/a
```

Sort it, sum it, or import it anywhere and the answer is wrong. The brackets are a negative in accounting, the comma is a decimal in half of Europe, and `n/a` silently becomes zero in most tools.

This page reads the column, writes one plain number per row, and keeps the original next to it.

https://mr-noor-aldeen.github.io/numberfix/

Part of a set of thirty-six small tools for spreadsheet files: https://mr-noor-aldeen.github.io/csv-tools/

## What it reads

- Currency symbols in front or behind, and three letter codes (`$`, `€`, `£`, `₹`, `USD`, `EUR`)
- Thousands separators as comma, dot, space or a non breaking space
- Decimal comma or decimal dot, worked out per value, or fixed for the whole column when you know the file's convention
- Brackets around a value as a negative, `500-` as a negative, and a leading minus
- A trailing `%`, noted rather than converted, because whether 12 means 12 or 0.12 is your decision

Anything else is reported as not a number, with the original value kept, instead of becoming a zero.

## Where it is careful

`1,234` is read as one thousand two hundred and thirty four, and `1,23` as one and twenty three hundredths. Both are guesses about a separator that is genuinely ambiguous, which is why the decimal setting is on screen and applies to the whole column the moment you pick it.

## Runs offline

One page, two scripts, no dependencies, no network calls. Open `index.html` from disk and it works.

## Checks

```
node test.js
```

Twenty-eight checks: every format above, brackets and trailing minus, the ambiguous single separator, the fixed-convention settings, the shape of the output table, and Arabic-Indic digits with an Arabic decimal mark and thousands mark.
