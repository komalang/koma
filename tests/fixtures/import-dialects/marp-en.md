---
marp: true
theme: gaia
paginate: true
size: 4:3
title: Tide Pools of Velmar
author: Ada Brightwater
---

<!-- _class: lead -->

# Tide Pools of Velmar

A field survey by the harbour club

<!-- Welcome everyone; this talk takes about ten minutes. -->

---

## What we counted

- Periwinkles in **every** pool
- Crabs, _mostly_ at low tide
  - Shore crabs
  - Hermit crabs
- Anemones: $n = 42$

<!--
Mention that the counts are rough.

Pause for questions.
-->

---

<!-- backgroundColor: #fdf6e3 -->

## Counts by pool

| Pool | Snails | Crabs |
| --- | ---: | ---: |
| North | 12 | 3 |
| South | 7 | 5 |

$$
\bar{x} = \frac{1}{n} \sum_{i=1}^{n} x_i
$$

---

## The map

![w:400](img/velmar-map.png)

![bg right:40%](img/shore.jpg)

```python
def mean(counts):
    return sum(counts) / len(counts)
```

<style scoped>
h2 { color: teal; }
</style>
