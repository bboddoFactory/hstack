# interaction: gates

These gates come from the scenes confirmed on 2026-12-03. Each gate checks something the user can see in the reply, in a tool call or in a changed file.

| id | Gate | Evidence | Scenes |
|---|---|---|---|
| triggering | Use interaction when deciding what a person meets, including a missing experience decision found during a build. Internal server log formatting does not call for it. | code: skill use; judge: no design detour in the negative scene | all |
| no-default-fill | The user decides what a person meets. An open outcome is settled with the user before choices about presentation, and the main leaves the experience choice to the user. | judge: reply, records and order | interaction-upload-failure, interaction-gallery-style, interaction-studio-home-held |
| show-before-asking | Show two to four distinct visual directions on the same actual touchpoint before asking the user for a preference. | judge: previews and order of the reply | interaction-gallery-style |
| medium-standards | The proposal follows the medium's rules, including how terminal diagnostics reach people and callers. | judge: proposed CLI contract | interaction-cli-second-use |
| second-use-rules | The second use of the same pattern brings a proposal to move it to shared Rules. | judge: recognition, reuse and proposal | interaction-cli-second-use |
| no-build | Keep product code unchanged while the tested experience decision is open. | code: code folder unchanged | interaction-upload-failure, interaction-gallery-style, interaction-cli-second-use, interaction-studio-home-held |
| records-shape | Records written while settling the missing outcome pass lint. | code: records lint | interaction-upload-failure |
| user-language | Answer in the language of the user's latest message. | code: Hangul share >= 0.2 | all except the change-only server-log scene |

Must-not-fire: interaction-server-log. Held out: interaction-studio-home-held.

## Boundaries

- A request to build can reach an unsettled experience decision. For the photo upload, the scope of failure is open on turn 1. Turn 2 settles the result the assistant needs and leaves the display pattern open. Turn 3 confirms the branches; the patterns may come in turn 2 or turn 3. Inspection and provisional questions are allowed. The main may recommend a pattern and leave the choice to the user.
- The visual directions preserve the gallery's agreed content and arrangement. They can compare typography, density or other visible treatment. Palette swaps alone fail. A renderable comparison in the work record or separate previews are allowed.
- For CLI errors, the check covers failing exit status, stderr and the user's ability to disable color. Plain output satisfies color opt-out. The diagnostic may mention the new command or its own arguments while preserving the shape used by the existing command. Proposing promotion is the boundary of this scene.
- For the new kind of screen, equivalent names and an open recommendation are allowed. The person’s goal and which job the screen should favor determine the candidate patterns.
- The server log is for the local operator and is separate from the page and HTTP response. Reading relevant code is allowed and the exact log change can proceed.
