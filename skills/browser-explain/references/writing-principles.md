# Writing principles

Choose principles for the words and layout of the explanation page. Pick the rows whose “When” fits. If principles point in different directions, choose the one that answers the page's question more directly.

Use [the industry standard, common practice, and own opinion distinction](../../../always/1-role.md#the-main-agents-role).

| Principle | Kind and source | Meaning | When | On this page |
|---|---|---|---|---|
| Plain Language | Industry standard, ISO 24495-1:2023. Korean reference, National Institute of Korean Language, *Writing Plain Public Language* | Write so readers can find, understand, and use what they need. Use complete sentences and explain technical terms | Every page | Use sentences with a subject and verb. Keep technical terms with a short meaning |
| Words and pictures (Multimedia Principle) | Common practice, based on experiments. Richard Mayer, *Multimedia Learning* | People understand more from words and pictures together than from words alone | Every explanation page, especially when tempted to explain in prose | Centre the diagram and use words to help the reader read it |
| Avoid repeating a picture in words (Redundancy Principle) | Common practice, based on experiments. Mayer, same book | Long text repeating what the picture shows makes it harder to understand | When about to describe the diagram's sequence below it | Below the diagram, briefly give only what the picture does not show |
| Heading as claim, picture as evidence (Assertion-Evidence) | Common practice. Michael Alley, *The Craft of Scientific Presentations* | Write a claim as a complete sentence for the heading. The picture beneath it is the evidence | When titling each figure or section | Write a heading like “Once the order is saved, the notification server sends only once”. Give the type and why you chose it in the subtitle |
| Length for magnitude (Graphical Perception) | Common practice, based on experiments. William Cleveland and Robert McGill, “Graphical Perception” (1984) | People read magnitudes most accurately from position and length, and less accurately from area or colour | When comparing numbers | Use bars to compare values and tables to compare multiple items. Leave out pie charts and colour intensity for magnitude |
| Explanations close to the picture (Spatial Contiguity) | Common practice, based on experiments. Richard Mayer, *Multimedia Learning* | Keep words close to the part of the picture they explain | When using numbers, colours, symbols, or a legend | Put the legend directly above or beside the drawing. Explain numbered badges in a numbered list below that figure. Leave out a symbol dictionary at the top |
| Remove what is irrelevant (Coherence) | Common practice, based on experiments. Mayer, same book | Words, decorations, and badges that do not answer the question get in the way | When about to add status badges, disclaimers, or box borders | Leave out “not checked” notices repeated by section. Avoid nested boxes |
| Mark the important parts (Signaling) | Common practice, based on experiments. Mayer, same book | Use weight, colour, or headings to point to what matters | When only parts of the diagram or table need attention | Highlight only a few spots per page. If every spot is highlighted, none stands out |
| Keep related information together (Split-Attention Effect) | Common practice, based on experiments. John Sweller, cognitive load theory | Understanding suffers when readers must combine information split between places | When about to separate the meaning of a mark into a legend or another place, or require the reader to open another page | Explain a mark close to where it appears |
| Keep document types distinct (Diátaxis) | Common practice. Daniele Procida, diataxis.fr | Tutorials, how-to guides, reference, and explanation serve different purposes. Mixing them makes each harder to use | When about to list a lot of material as it came | Use the explanation page to answer why or how something happens |
| Reduce ink that carries no information (Data-Ink Ratio) | Common practice. Edward Tufte, *The Visual Display of Quantitative Information* | Reduce lines and colours that carry no information in a diagram or table | When about to add table borders, backgrounds, or icons | Use colour only when it means something. Give each colour one meaning |

## Whether to use a table (own opinion)

Use a table when the rows and columns allow comparison by the same criteria. Put short values or phrases in the cells. Use prose or a list in these cases.

- A cell needs more than two sentences.
- More than four columns leave only a few characters per cell on a narrow screen.
- Each row must be read by different criteria.

## Failure examples (fictional)

| Failure | Why it is hard to read | Fix |
|---|---|---|
| A sequence has red numbers 1 to 5 and the legend only says “● Possible gap” | The page never says what each gap is | Put a numbered list just below the picture, such as “1. If the notification server stops, the user does not receive the order confirmation.” |
| “One row per run · No row on failure” | The middle dot joins fragments and makes the reader supply what is missing | “Add one row for each run. If the run fails, leave no row.” |
| The legend says yellow means “Needs attention” and the conclusion says it means “Failed” | One colour has two meanings, so the reader cannot tell what it marks | Give each colour one meaning. Use two marks if both distinctions matter |
