# Racha · control de ganancias

Web estática para GitHub Pages, con una interfaz de dashboard y registros aislados por cuenta de Google mediante Firebase Authentication y Cloud Firestore.

## Conectar Firebase

1. Crea un proyecto Firebase y añade una aplicación web.
2. En **Authentication → Sign-in method**, activa **Google**.
3. En **Authentication → Settings → Authorized domains**, añade el dominio GitHub Pages del sitio, por ejemplo `tuusuario.github.io`.
4. Crea la base de datos en **Firestore Database**.
5. Copia la configuración pública de tu app web en `firebase-config.js` (apiKey, authDomain, projectId y appId).
6. Publica el contenido de `firestore.rules` desde **Firestore → Rules**. Las reglas solo permiten a cada usuario leer, crear y borrar documentos bajo su propio UID.

La configuración web de Firebase identifica el proyecto; no es una contraseña. Nunca añadas claves de administrador de Firebase o credenciales de servicio a este repositorio.

## Publicar en GitHub Pages

El contenido de esta carpeta debe estar en la raíz del nuevo repositorio. El workflow de `.github/workflows/pages.yml` publica la rama `main` con GitHub Actions. En GitHub, activa Pages con **Build and deployment → Source: GitHub Actions**. El sitio usa Google Fonts y el SDK modular de Firebase servido desde el CDN oficial.

## Datos

Los ingresos viven en `users/{uid}/earnings` de Firestore. El frontend consulta solo los últimos seis meses para la cuenta autenticada, convierte los importes a céntimos y ofrece búsqueda, eliminación y exportación CSV.

