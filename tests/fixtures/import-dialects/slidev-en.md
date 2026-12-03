---
theme: seriph
title: Harbour Lights
author: Ada Brightwater
aspectRatio: 16/9
transition: slide-left
---

# Harbour Lights

A fictional study of lighthouse beams

<!-- Open with the photo of the old tower. -->

---
layout: two-cols
---

# Two kinds of beam

- Fixed beams
- Rotating beams

::right::

```ts {2,4-5}
const beams = ['fixed', 'rotating']
const period = 12
function flash(t: number) {
  return t % period
}
```

<!-- Point at the highlighted lines. -->

---
layout: section
---

# Measurements

---

## Brightness over the night

$$
L(t) = L_0 \, e^{-t/\tau}
$$

<v-click>

The beam fades by *dawn*.

</v-click>

<Counter :count="10" />

| Hour | Lux |
| --- | --- |
| 22 | 340 |
| 04 | 120 |

---
layout: image-right
image: img/tower.png
---

## The tower

![Old tower](img/tower.png)

<!-- Thank the keepers. -->
