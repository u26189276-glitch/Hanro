#!/bin/sh
# Runs the bot match report for all difficulties at once.
for d in rookie club pro elite; do npx tsx tools/matches.ts ${1:-40} $d & done; wait
