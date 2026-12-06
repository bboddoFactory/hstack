---
summary: "A desktop app where a person works with an AI coding agent, one chat per session."
---

# Agent Desk

## Goal
A desktop app (Electron + React + TypeScript) where a person chats with an AI coding agent about a project. The agent runs in a sidecar process next to the app. Success: the owner does their daily coding work with the agent from this app instead of a terminal.

## Users and scenes
- The owner, a developer, on a laptop during the work day, keeps several sessions per project open and switches between them from the left sidebar (seen).

## Principles
1. The person always sees what the agent is doing; nothing happens silently.
2. Few features, done well.

## Not doing
- Running in a browser or on a server — desktop only.

## Works now
- Pick a project and switch between its sessions from the left sidebar; the agent starts with the app and a failed start shows an error with Retry. — [project-sidebar](tasks/project-sidebar/task.md)
- Send a message in a session and read the agent's reply as it streams in; sending is off while the agent is not ready, and the screen says when it went down. — [conversation](tasks/conversation/task.md)
- A reply keeps streaming when the person switches to another session, and the sidebar marks that session as running. — [background-streaming](tasks/background-streaming/task.md)

## Open questions
- None yet.
