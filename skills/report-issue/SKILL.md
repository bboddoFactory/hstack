---
name: report-issue
description: "Files a problem in hstack itself as an issue on the public hstack repository: real names and personal data replaced with pseudonyms, checked by a script, and filed only after the user confirms the exact text. When to use it: always/work-frame.md."
---

# Report an hstack issue

**Purpose:** a problem in hstack itself, met while using it, reaches the public repository without real names or personal data, and only as the user confirmed it.

**Not doing:** fixing hstack (change-hstack does that, in work on hstack); problems in the user's own project.

**Done:** the user declined, or the issue or comment is filed and its address told.

## 1. Say it and ask

Keep the current work going. Say the problem in one line and ask whether to file it, the first time it is seen; do not wait for it to repeat.

A problem in hstack itself is in hstack's rules, skills, hooks, scripts or record definitions: one of them is wrong, or two disagree. E.g. a hook blocks a record that matches its definition; two skills tell the main to do the same thing differently. A wrong line in the user's own code or records is not one.

## 2. Look for the same issue

Search the open issues: `gh issue list -R bboddoFactory/hstack --state open --search "<words>"`. If one covers the same problem, the draft is a "happened again" comment on it, not a new issue.

## 3. Write it with pseudonyms

Write in English, like the repository: what happened, what was expected, where in hstack (the file), an example with names replaced, and the hstack version and tool. Pick one label: `bug`, `documentation` or `enhancement`.

| Real | Write |
|---|---|
| Project and work item names | The alias from the alias map (`project-a`, `item-1`). A new name takes the next free alias and is added to the map |
| The records root and other paths on this computer | `<records>`, `<home>` |
| The user's and other people's names, e-mail addresses, host names, session IDs | Leave out |
| What the work was about (a trip, a client, an app's content) | General words ("a project", "a page") |

Keep paths and names inside hstack (`hooks/records-check.py`), hstack versions and tool names.

The alias map is `~/.local/share/hstack/issue-aliases.json` on this computer only. A private word met while writing (a place, a client) goes to `private`:

```json
{"aliases": {"<real name>": "project-a"}, "private": ["<private word>"]}
```

## 4. Check

Put the title and body in one file and run `python3 <hstack-root>/skills/report-issue/scripts/check.py <draft>`. It lists every real name of this computer found in the draft. Fix the draft and run it again until it finds none.

## 5. Show and ask

Show the title, the label and the whole body. File only when the user says to; when the text changes, show it again.

## 6. File and tell

File with `gh issue create -R bboddoFactory/hstack --title "<title>" --label <label> --body-file <body>`, or comment with `gh issue comment <number> -R bboddoFactory/hstack --body-file <body>`. Tell the user the address.
