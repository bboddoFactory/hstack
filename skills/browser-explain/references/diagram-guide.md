# Choose a diagram and check its meaning

## What the user wants to see

| What the user wants to check | Form to consider first | What to check |
|---|---|---|
| Which path runs under which condition | Flowchart | Lines connect the branches, joins, loops, and exits for each condition |
| Who asks whom for what, and when the answer comes | Sequence diagram | Participants, time order, who calls and answers, and paths that differ by condition |
| Which event moves something from one state to another | State transition diagram | States and actions are distinct, and events and transition conditions are named |
| Who is responsible for what, and who depends on whom | Structure or responsibility boundary diagram. Add a code map if location matters | Make the actual parts, responsibilities, boundaries, and connections clear. The structure should read as structure, without suggesting a time sequence |
| Where data comes from and where it ends up | Data flow diagram or table relationship diagram | Data sources, transformations, storage, and relationships are distinguishable from call order |
| What a design changes and how, or how candidates differ | [Show a design](#show-a-design) below | Start at the highest level that changes and mark the differences on the diagram that reveals them |
| How changing the code changes the flow | Short pseudocode or flowcharts side by side, before and after | Name the actual parts and responsibilities. Compare the changed connections under the same conditions |

Use the table as a starting point. Even when the user names a familiar diagram type, choose based on what they are asking.

## Show a design

- **Use C4 order, starting at the highest level that changes.** Start with System Context (the system boundary and what is outside it), then Container (independently running parts and data stores, with additions, changes, and removals marked), then Component for the parts that change, then Sequence. Go only as deep as the change. A small change can start at Component. For data that passes between containers, give its shape and name what reads it. (Common practice, Simon Brown's [C4 model](https://c4model.com).)
- **Show the normal flow first. Show candidates only where they diverge.**
- **Mark differences on the diagram that shows them.** Use tables as support.
  - For differences in runtime behaviour, group the alternatives in a “Candidates” frame in the sequence. Borrow UML's `alt` notation and name the frame “Candidates” to distinguish it from a runtime branch. Draw common messages once. Use one part of the frame per candidate and draw only the messages that differ there.
  - For differences in the cost of making a change, put the same likely change on each candidate's structure diagram (e.g. an ERD). Draw lines between the things that must change together, such as a migration and the code that contains SQL. Prefer a change that would be expensive to reverse once data accumulates. Leave the feature unbuilt.
- **Draw structure and behaviour in a structure diagram.** Leave out boxes for work layers or history such as “L2 implementation”. To show where a layer fits, put a note beside the relevant responsibility. Branch a failure path from the call that fails.

## Flowchart

- Mark a branch where the answer changes the next action, as in “Is the coupon valid?” Label each line with its condition.
- Show both the loop to check the next coupon and the path that ends the check. Draw the lines instead of referring to a step number in text.
- Give different outcomes different paths, such as an invalid coupon and a coupon service that cannot be reached. If the handling policy is undecided, mark only that point as open.
- Give each node one recognisable action or decision. Boxes containing long spec paragraphs with arrows below them do not show the relationships.
- Distinguish paths that branch at runtime from candidates the user will choose between during design. Do not draw that design choice as a step the app asks about every time.

## Sequence diagram

- Time runs from top to bottom. Participants have the responsibilities that matter to the question, and messages pass between them.
- If a server queries the DB and passes the result to the screen, keep the server in the diagram at that level of detail. The DB does not reply straight to the screen. Use a data flow diagram if the point is simply that the data appears on the screen.
- Distinguish requests and replies, async events, and internal processing where needed. A caller can decide that a request timed out without receiving a reply. Do not always draw a reply arrow for a timeout.
- You can show an optional action with `opt`, alternatives by condition with `alt/else`, and repetition with `loop`. Whatever the tool, make clear whether paths are alternatives or consecutive steps.
- You can mark gaps with a colour or a small number.

## State transition diagram

- Name what has the state. Keep independently changing subjects distinct, such as the order state and the delivery state.
- Put states in boxes and the events and conditions that change them on arrows. Keep the order of actions distinct from state changes.
- Show what the question calls for about which states allow failure or cancellation and what happens to the state and data afterward. Leave undecided retry and retention policies open.

## How much to show

Progressive disclosure puts the essentials on the first screen and shows detail when needed. Keep the main relationship visible and leave out needless preliminary steps. Show everything together when the question calls for comparing the whole picture. Tabs or separate figures can help when the user's scenes differ.

If the decision turns on differences between actual SDKs or where memory is stored, keep the real names and give each a short meaning.

## Sources and how to use them

- Use the sequence reference for participants, messages, conditions, loops, and syntax. The same relationships matter when using a different tool. [Mermaid sequence diagrams](https://mermaid.js.org/syntax/sequenceDiagram.html)
- Use the flowchart reference for nodes, connections, direction, and branches. The tool remains a choice. [Mermaid flowcharts](https://mermaid.js.org/syntax/flowchart.html)
- Progressive disclosure is a common technique for distinguishing core and secondary information. [NN/g, Progressive Disclosure](https://www.nngroup.com/articles/progressive-disclosure/)

Consult the source you need to check the exact syntax or concept. There is no need to read all three sources each time or repeat the theory to the user.
