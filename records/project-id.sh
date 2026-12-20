#!/bin/sh
# Print the project name for the current directory on one line. Kept for callers outside this repository;
# `records.py resolve` decides the name.
exec python3 "$(dirname "$0")/records.py" resolve
