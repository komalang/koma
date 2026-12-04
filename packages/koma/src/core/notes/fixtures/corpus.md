---
title: Corpus of every construct
---

# Marks and text

Plain, *emphasis*, **strong**, ~~struck~~, `code`, and a [link](https://example.com).
A soft break above, an autolink <https://example.com/a_b>, and https://example.com/bare.
Escapes: \*not emphasis\* and 2*3*4 and file_name_v2.
Entities: &amp; &lt; &copy; and a [reference] with no definition.
Inline math $E = mc^2$ and a price of $5 and $10.
Raw inline <span class="hi">HTML</span> and <b onclick="x()">unsafe</b>.

---

# Blocks

## A heading

Setext heading
--------------

> A quote with **marks**
> and a second line.

1. first
2. second
   - nested
   - [x] done
   - [ ] open

5. starts at five

- [x] a task
- a plain item

***

    indented code
    second line

| Left | Center | Right |
| :--- | :----: | ----: |
| a | b | c |
| d | | f |

<div class="raw">A raw <em>block</em></div>

---

# Code and math

```ts {2,4-5} showLineNumbers
const a = 1
const b = 2
const c = 3
const d = 4
const e = 5
```

```diff
- old
+ new
```

```mermaid
graph LR
  A --> B
```

```
plain fence
```

$$
\int_0^1 x^2 \, dx = \frac{1}{3}
$$

```ts {1|2-3}
step one
step two
step three
```

---

# Figures, grids, footnotes

:::figure
![Wave](wave.png)

**Fig. 1** A wave.
:::

::::grid{cols=3}
:::figure
![a](a.png){width=40% .round #first}
:::

Text in the grid.
::::

A claim with a note[^1] and another[^two].

[^1]: The first note.
[^two]: The second note with *marks*.

:::notes
Say this slowly.
Then wait.
:::

---
layout: two-cols
---

# Two columns

Left side.

::right::

Right side with ![chip](chip.png){width=600 height=320 .round #chip}.

---

# Boxes

Body under the boxes.

:::box{x=100 y=200 w=300}
A box with **text**.
:::

:::box{x=1 y=2 w=3 step=1}
Step one box
:::

:::box{x=400 y=350 w=400}
![plot](assets/plot.png)
:::

:::box{x=500 y=500 w=200 h=100 shape=ellipse}
:::

:::unknown{a=1}
An unknown directive.
:::

---
layout: section
---

# A section

---
layout: title-lead-body
---

# Title with a lead

## The lead line

Body after the lead.
