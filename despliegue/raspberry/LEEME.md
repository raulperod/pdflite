# PDFLITE en la Raspberry Pi

Cómo instalar, publicar y mantener PDFLITE en una Raspberry Pi 5, aunque la
comparta con otros proyectos: los guiones de esta carpeta solo tocan lo de
PDFLITE.

Cambie `pdf.ejemplo.com` por su dirección y `usuario@equipo` por su acceso SSH.

Los comandos en bloques `bash` se escriben en la Pi; los de `powershell`, en
Windows, desde la carpeta del proyecto.

## 1. Qué se instala

| Pieza | Dónde | Qué es |
|---|---|---|
| `pdflite.service` | `/etc/systemd/system` | La aplicación, con el usuario `pdflite`, solo en `127.0.0.1:8011` |
| `pdflite-tunel.service` | `/etc/systemd/system` | Su propio túnel de Cloudflare; métricas en `127.0.0.1:20280` |
| El programa | `/opt/pdflite/versiones/<fecha-hora>` | Una carpeta por versión; `/opt/pdflite/actual` apunta a la activa |
| Ajustes | `/etc/pdflite/entorno` | Límites de tamaño, páginas y trabajos |
| Token del túnel | `/etc/pdflite/tunel.token` | Solo lo puede leer `root` |
| Temporales | `/var/cache/pdflite` | Se vacían en cada arranque |

PDFLITE **no tiene usuarios propios** y no escucha en la red: se entra solo por
Cloudflare, que pide un código por correo a las personas de su lista.

La Pi necesita Raspberry Pi OS de 64 bits, Python 3.11 o superior y 1 GB libre:

```bash
sudo apt install python3-venv curl
```

## 2. Instalar y publicar

Siga este orden: así la dirección nunca queda abierta. Los menús de Cloudflare
cambian de nombre; guíese por lo que hacen.

1. **Código por correo.** Zero Trust → Settings → Authentication → Login
   methods: que esté «One-time PIN».
2. **Aplicación de Access.** Access → Applications → Add an application →
   Self-hosted. Nombre `PDFLITE`, dirección `pdf.ejemplo.com`, duración de la
   sesión **1 semana**. Política «Allow» con el selector «Emails» y los correos
   autorizados. Anote el *team name* y el *Application Audience (AUD) tag*.
3. **Crear el túnel.** Networks → Tunnels → crear uno de tipo cloudflared llamado
   `pdflite` y copiar su token. **No ejecute** la orden `cloudflared service
   install …` que muestra el panel; sí puede pegarla entera cuando el instalador
   pida el token.
4. **Instalar en la Pi.** Arma el paquete, lo copia e instala. Pide la contraseña
   de la Pi, la de `sudo` y el token (no se ve al pegarlo):

   ```powershell
   powershell -ExecutionPolicy Bypass -File despliegue\raspberry\desplegar.ps1 -Pi usuario@equipo
   ```

5. **Publicar la dirección.** En el túnel `pdflite`, agregue el nombre público
   `pdf.ejemplo.com` con servicio `http://127.0.0.1:8011`. Antes de guardar,
   active **Protect with Access** con el *team name* y el *AUD tag* del paso 2.
   En SSL/TLS, «Always Use HTTPS» encendido.

## 3. Comprobar

```bash
sudo bash /opt/pdflite/actual/despliegue/raspberry/comprobar.sh --publico https://pdf.ejemplo.com
```

Debe terminar en «Todo en orden». Además, a mano:

- Desde el móvil con datos, entrar con el código y unir dos PDF.
- Con un correo que no esté en la lista, no se entra.
- Desde otro equipo de la oficina, `http://IP-de-la-Pi:8011` no responde.
- Tras reiniciar la Pi, PDFLITE y los demás proyectos vuelven solos.

## 4. Mantenimiento

**Actualizar.** Con los cambios guardados en un commit, la misma orden de
instalar:

```powershell
powershell -ExecutionPolicy Bypass -File despliegue\raspberry\desplegar.ps1 -Pi usuario@equipo
```

La versión nueva se prepara con la anterior en marcha. Si no responde en 30
segundos, vuelve sola a la anterior.

**Añadir o quitar personas.** Access → Applications → PDFLITE → Policies. Para
echar ya a alguien que está dentro, revoque además su sesión. No hay que tocar
la Pi.

**Cambiar el token** (por ejemplo, si se filtró): renuévelo en el panel y

```bash
sudo bash /opt/pdflite/actual/despliegue/raspberry/instalar.sh --cambiar-token
```

**Cambiar límites.** Edite los ajustes y reinicie:

```bash
sudo nano /etc/pdflite/entorno
```

```bash
sudo systemctl restart pdflite
```

**Registros.** La aplicación solo anota fallos, nunca nombres ni contenido de
documentos.

```bash
sudo journalctl -u pdflite -n 50
```

```bash
sudo journalctl -u pdflite-tunel -n 50
```

**Quitar.** Borra solo lo de PDFLITE y pide confirmación. Después borre en
Cloudflare el túnel, la dirección y la aplicación de Access.

```bash
sudo bash /opt/pdflite/actual/despliegue/raspberry/quitar.sh
```

## 5. Emergencia sin Cloudflare

Desde un equipo que pueda entrar a la Pi por SSH; deje la ventana abierta y abra
`http://localhost:8011`:

```powershell
ssh -L 8011:127.0.0.1:8011 usuario@equipo
```

## 6. Otros proyectos en la misma Pi

PDFLITE usa los puertos 8011 y 20280 y tiene su propio túnel. Si el instalador de
otro proyecto ofrece usar o quitar `pdflite-tunel`, conteste que no.

Para que `comprobar.sh` diga también si los demás servicios están en marcha,
escríbalos en `/etc/pdflite/vecinos`, uno por línea (por ejemplo,
`otra-web.service`):

```bash
sudo nano /etc/pdflite/vecinos
```

## 7. Si algo falla

| Qué pasa | Qué hacer |
|---|---|
| Un puerto está ocupado | `sudo ss -ltnp 'sport = :8011'` dice quién es. No se cambió nada |
| El túnel no conecta | Lo normal es un token de otro túnel: repita con `--cambiar-token` |
| `comprobar.sh` dice que Access no protege | Quite ya el nombre público del túnel y revise «Protect with Access» |
| La página dice que el servidor no está disponible | `sudo systemctl status pdflite` y su registro |
| «Hay muchas tareas en marcha» | Hay dos trabajos a la vez y cuatro esperando. Si es frecuente, vea «Memoria» |
| «El archivo tardó demasiado» | El plazo es de 90 segundos: Cloudflare corta a los 100. Divida el PDF |

**Memoria.** Dos trabajos caben en el tope de 1.5 GB. Para subir
`TRABAJOS_SIMULTANEOS` hay que subir también `MemoryHigh` y `MemoryMax` en
`pdflite.service` y volver a desplegar. Si `comprobar.sh` avisa de que el control
de memoria está apagado, añada `cgroup_enable=memory` al final de la única línea
de `/boot/firmware/cmdline.txt` y reinicie la Pi cuando convenga a los demás
proyectos.

**Privacidad.** Los PDF viajan cifrados, pero Cloudflare los descifra en su red
para hacerlos llegar a la Pi. Las subidas grandes pasan por un archivo temporal
en el disco de la Pi, que se borra al terminar.
