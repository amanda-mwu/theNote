#!/usr/bin/env bash
# One report out of those of several machines, for publish.sh. A stage without a report is named: its machine never came, or it broke off.
#   tools/ios/together.sh REPORTS TARGET STAGES      REPORTS holds report-build, report-app...; STAGES: '["app","ended"]', what was asked for
set -euo pipefail
reports=$1 target=$2 stages=$3
mkdir -p "$target"
for name in build $(echo "$stages" | tr -c '[:lower:]' ' '); do
  from=$reports/report-$name
  echo "######## $name"
  if [ ! -s "$from/report.txt" ]; then echo 'NO REPORT: nothing is known about this one.'; echo; continue; fi
  cat "$from/report.txt"
  for file in "$from"/*.jpg; do
    [ -e "$file" ] || continue
    to=$target/$(basename "$file")
    # Pictures of a journey only have a number in front.
    case $(basename "$file") in [0-9]*) to=$target/$name-$(basename "$file") ;; esac
    [ ! -e "$to" ] || to=$target/$name-$(basename "$file")
    cp "$file" "$to"
  done
done > "$target/report.txt"
