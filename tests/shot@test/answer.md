# How to compare two batches of seeds

Start with **ten seeds per batch**. Keep the paper *damp*, and change only one thing at a time.

## Set up the trial

1. Label two trays.
2. Put one tray in each location.
   - [x] Count the seeds
   - [ ] Record the temperature
     - [ ] Repeat at dusk

> [!note] Use the same definition of germination each day.
> Count a seed when the first root appears.

| Tray | Sprouted | Rate |
| :--- | -------: | ---: |
| A | 8 | 80% |
| B | 6 | 60% |

## Calculate the rate

Divide the number that sprouted by the total. In JavaScript, use `Math.round` for whole percentages.

```js
function rate(count, total) {
    return Math.round(100 * count / total);
}
```

---

**Bottom line:** Tray A leads by ==20 percentage points==. With only ten seeds per tray, repeat the trial before drawing a conclusion.

![Tray layout](images/trays.png)
