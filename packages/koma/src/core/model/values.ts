export interface SlideValues {
  /** The text along the bottom of the page. */
  footer?: string
  /** Which page this is, from 1, and how many there are. */
  page: number
  pages: number
  /** Whether the page number is shown. */
  paginate: boolean
  /** A picture for the right half of the page, by path (LYT-014): the slide's own only. */
  image?: string
}
