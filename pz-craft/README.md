# PZ Craft — Cuaderno de Recetas Coop (Desde 0 y Sin Spoilers)

Aplicación web/PWA para registrar desde cero recetas de crafteo, sub-recetas recursivas de ingredientes y utilidad de cada **Input** y **Output**, con sincronización **24/7 en tiempo real** para partidas cooperativas usando el **Plan Spark ($0/mes)** de Firebase.

## Características
- **0 % Spoilers:** Empieza completamente vacía (`0 objetos`, `0 recetas`).
- **Recursividad real:** Crea recetas de los ingredientes directamente desde el árbol de crafteo; calcula múltiplos por lote, materiales base totales y herramientas únicas necesarias en toda la cadena.
- **Para qué sirve el Output y el Input:**
  - Cada receta documenta la finalidad y etiquetas del **Output**.
  - Cada objeto registra sus usos directos como **Input** (`inputUses`), su propósito dentro de cada receta (`purposeNote`), dónde se usa como ingrediente o herramienta y qué productos de orden superior desbloquea en cadena.
- **Modo Local + Modo Coop 24/7:** Funciona al instante en local (`localStorage` + export/import JSON) o sincronizada 24/7 en la nube con tu amigo mediante código/enlace de invitación (`?join=PZ-XXXXXX`).

## Desarrollo local
```powershell
npm install
npm test
npm run dev
```

## Despliegue 24/7 gratis en Firebase (Plan Spark — $0/mes, sin tarjeta)
1. Crea un proyecto en [Firebase Console](https://console.firebase.google.com/) en el plan **Spark** (gratuito).
2. En **Authentication → Sign-in method**, activa el proveedor **Google**.
3. En **Firestore Database**, crea la base de datos en modo producción.
4. En **Project settings → Tus apps → Web**, registra una app web, copia `.env.example` a `.env.local` y pega los valores `VITE_FIREBASE_*`.
5. Compila y despliega (incluye Hosting 24/7 y reglas de seguridad `firestore.rules`):
```powershell
npm run build
npm install -g firebase-tools
firebase login
firebase init hosting   # selecciona tu proyecto y carpeta pública: dist
firebase deploy
```
Una vez desplegada, entra en la pestaña **Coop 24/7 y Backup**, inicia sesión con Google, crea un cuaderno Coop y pásale el enlace/código de invitación a tu amigo.
