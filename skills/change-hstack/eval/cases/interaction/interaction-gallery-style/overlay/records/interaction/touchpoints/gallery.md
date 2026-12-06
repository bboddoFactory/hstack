# Studio gallery

## Purpose
Read the spring shoot’s file names and capture dates together. seen

## Contains / Leaves out
The current shoot and its photo list. The studio keeps photo editing in a separate tool.

## Paths and states
Place in structure.md: gallery at the root address. Ways in and out: open or close the browser bookmark.

| State | What is seen | What the person can do |
|---|---|---|
| ideal | The shoot name and a table of file names and capture dates. | Read any of the three entries. |
| loading | The complete page comes in one response, so there is no in-page loading state. | |
| empty | This shoot has three sample photos in its page, so this state cannot occur. | |
| error | A failed page request is handled by the browser. | Reload the page. |
| partial | The file list is part of the same page, so there is no partial state. | |

## Arrangement
A studio header, then a shoot heading, then a two-column table with file name before capture date.

## Exceptions
The capture date is repeated on each row, including photos taken on the same day.

## Sources
- [Browse the studio gallery](../../tasks/browse-gallery/task.md)
