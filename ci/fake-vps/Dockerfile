# A stand-in for a small VPS: sshd + Docker, so the generated deploy scripts run exactly as they would on a server.
FROM docker:dind
RUN apk add --no-cache openssh-server bash curl rsync \
 && ssh-keygen -A \
 && adduser -D -s /bin/bash deploy \
 && addgroup deploy docker \
 && sed -i 's/^deploy:!/deploy:*/' /etc/shadow \
 && printf 'PasswordAuthentication no\nPubkeyAuthentication yes\nPermitRootLogin no\nAllowUsers deploy\n' >> /etc/ssh/sshd_config
COPY entrypoint.sh /usr/local/bin/fake-vps-entrypoint
RUN chmod +x /usr/local/bin/fake-vps-entrypoint
ENTRYPOINT ["fake-vps-entrypoint"]
