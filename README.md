# Control de clientes

El registro local está en `data/clients.json`. Contiene los datos importados del Excel y se conserva fuera de la publicación del código.

## Abrir en la computadora

Ejecuta `Abrir gestor.cmd` y entra a http://127.0.0.1:3000. Se requiere Node.js instalado.

## Uso

Selecciona un apartado, busca un nombre o folio y pulsa **Editar**. Puedes cambiar los datos, el estado y la forma de pago. **Nuevo cliente** agrega un registro al apartado elegido. Las modificaciones se guardan al pulsar **Guardar cambios**.

Las filas con relleno amarillo en el Excel se importaron como transferencia para el despacho. Las demás se importaron como efectivo para el contador. Los apartados de pagados y las notas explícitas de pago se reflejan en el estado. Los registros sin estado claro quedaron como **Sin revisar**. Una persona puede aparecer en varios apartados, tal como en el Excel.

La versión publicada usa almacenamiento compartido de Vercel. La copia local funciona por separado y sus cambios no se sincronizan automáticamente con la página publicada.

El enlace publicado permite consultar y modificar los registros a cualquiera que pueda abrirlo. Compártelo con cuidado, pues contiene datos personales y de pagos.
