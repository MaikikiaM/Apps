# QuiggLocal — Control LED RGBIC 100% Privado

Aplicación móvil Android (`QuiggLocal_v1.0.apk`) y panel web local diseñada específicamente para controlar tiras **QUIGG Smart LED RGBIC 6 m · 24 V · 3 W/m (18 W máx.) · IP65** (y controladores libres **WLED / OpenBeken / ESPHome**) sin usar la app china ni enviar datos a la nube.

---

## 1. Instalación en tu móvil Android
1. Copia el archivo `QuiggLocal_v1.0.apk` (o `QuiggLocal.apk`) a tu móvil Android.
2. Ábrelo desde el gestor de archivos y permite la instalación de aplicaciones de origen conocido.
3. Abre **QuiggLocal**. Por defecto arranca en modo **Simulador Local** para que pruebes toda la interfaz (Pintura RGBIC de 6 metros por segmentos, Escenas, DIY, Música local por micrófono, Horarios y Auditoría de paquetes).

---

## 2. Uso desde PC (opcional)
Si quieres controlarla desde el navegador de tu ordenador en lugar del móvil:
```powershell
cd quigg-led-local
# Terminal 1: Puente local 100% LAN en 127.0.0.1:8787
npm.cmd run bridge
# Terminal 2: Interfaz web
npm.cmd run dev
```
También puedes escanear tu Wi-Fi directamente desde consola con:
```powershell
npm.cmd run discover
```

---

## 3. Cómo evitar que la tira QUIGG envíe datos fuera de casa

La app **QuiggLocal** bloquea por código (`LocalNetworkGuard` + `CSP`) cualquier conexión a Internet: solo permite IPs privadas RFC1918 (`192.168.x.x`, `10.x.x.x`, `172.16-31.x.x`).

Para impedir que la **propia cajita blanca de QUIGG** envíe telemetría a servidores chinos, elige uno de estos 3 niveles (disponibles también explicados dentro de la pestaña **Seguridad → Cortar Salida LED** de la app):

1. **Nivel 1 — Bloqueo en tu Router (sin abrir ni soldar nada):**
   - Asigna IP fija DHCP a la tira LED en tu router y activa el **bloqueo de acceso a Internet / WAN** para esa MAC/IP (y opcionalmente bloquea `*.tuyaeu.com`, `*.tuyacn.com`, `*.tuyaus.com`, `*.iot-dns.com`).
   - Configura la tira en QuiggLocal con driver **QUIGG Stock · Tuya LAN TCP** (`IP`, `Device ID`, `Local Key` de 16 caracteres, versión `3.4`).
2. **Nivel 2 — Reemplazar el firmware del chip original (OpenBeken):**
   - Si abres la caja y monta un chip Beken (`BK7231N / CB3S / CBU`), flashea **OpenBeken** por Tuya-Cloudcutter o adaptador UART 3.3V y selecciona el driver **OpenBeken** en QuiggLocal.
3. **Nivel 3 — Control 100% libre e inviolable (ESP32 + WLED a 24V):**
   - Guarda la caja blanca de QUIGG en un cajón. Conecta la fuente original **24V** a la tira (`+24V` y `GND`), añade un reductor `24V -> 5V` para alimentar un **ESP32 (~5 €)** flasheado con **WLED**, y une `GPIO16` (con resistencia 330 Ω) al pin `DATA` de la tira. Selecciona **WLED Nativo** en QuiggLocal.
