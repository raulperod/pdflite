# Una «Pi» de usar y tirar: Debian con systemd, como Raspberry Pi OS. La usa ensayo.sh.
ARG DEBIAN=bookworm
FROM debian:${DEBIAN}
RUN apt-get update -q \
    && apt-get install -y -q --no-install-recommends systemd systemd-sysv dbus python3 python3-venv \
        curl ca-certificates iproute2 procps \
    && rm -rf /var/lib/apt/lists/*
STOPSIGNAL SIGRTMIN+3
# En un equipo real systemd comparte la raíz; en un contenedor no, y sin eso no puede entregar
# el token (LoadCredential) a los servicios.
CMD ["/bin/sh", "-c", "mount --make-rshared / && exec /sbin/init"]
