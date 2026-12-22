# Instrucciones de revisión

Es grave (Important) todo cambio que pueda:

- entregar a una persona el documento de otra, o devolver un PDF dañado o incompleto como si
  estuviera bien;
- dejar documentos en disco, o escribir su nombre, contenido o contraseña en un registro;
- publicar datos privados: dominio real, acceso a la Pi, correos o tokens;
- hacer accesible la aplicación sin pasar por Cloudflare Access;
- impedir que una actualización vuelva sola a la versión anterior;
- tocar en la Pi algo que no sea de PDFLITE.

Reglas:

- Cada hallazgo lleva archivo y línea, y dice con qué entrada o en qué situación falla.
- Si el error se repite en otros lugares, nómbralos en el mismo hallazgo.
- No repitas lo que ya revisan las pruebas y la compilación, ni comentes `package-lock.json` o
  `requirements.lock`, salvo una dependencia nueva que no se explique.
- Estilo y nombres son menores (Nit): cinco como máximo.
