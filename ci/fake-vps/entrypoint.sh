#!/bin/sh
set -eu
mkdir -p /home/deploy/.ssh
printf '%s\n' "$AUTHORIZED_KEY" > /home/deploy/.ssh/authorized_keys
chown -R deploy:deploy /home/deploy/.ssh
chmod 700 /home/deploy/.ssh && chmod 600 /home/deploy/.ssh/authorized_keys
/usr/sbin/sshd
exec dockerd-entrypoint.sh --insecure-registry registry:5000
