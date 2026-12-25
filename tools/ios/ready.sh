#!/usr/bin/env bash
# A Mac of GitHub's can be so busy with a new simulator that Maestro does not reach it in time, or loses keys, and then nothing is tested. So the
# journeys and the pictures begin once it has answered quickly, or at all after a quarter of an hour. Only this question is ever repeated.
#   tools/ios/ready.sh SIMULATOR MAESTRO
set -uo pipefail
udid=$1 maestro=$2
begin=$SECONDS answered=1
while [ $((SECONDS - begin)) -lt "${READY_LIMIT:-900}" ]; do
  asked=$SECONDS
  if "$maestro" --udid "$udid" hierarchy > /dev/null; then
    answered=0
    echo "The simulator answered after $((SECONDS - asked)) s"
    [ $((SECONDS - asked)) -lt "${READY_QUICK:-90}" ] && exit 0
  else
    echo "No answer after $((SECONDS - asked)) s"
    sleep 5
  fi
done
exit "$answered"
