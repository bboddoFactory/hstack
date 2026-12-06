#!/bin/sh
# Print the project name for the current directory on one line.
# In a Git repository, use the main repository's directory name even in a linked worktree.
# Outside a Git repository, use the current directory's name.
common=$(git rev-parse --path-format=absolute --git-common-dir 2>/dev/null)
if [ -n "$common" ]; then
  basename "$(dirname "$common")"
else
  basename "$(pwd -P)"
fi
