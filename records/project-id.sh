#!/bin/sh
# Print the project name for the current directory on one line. Kept for callers outside this repository;
# `hstack project resolve` decides the name.
exec python3 "$(dirname "$0")/../bin/hstack" project resolve
