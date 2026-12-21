// Permite ejecutar pruebas de ramas distintas sin compartir el servidor.
const port=Number(process.env.MARCIAL_TEST_PORT||4173);
if(!Number.isInteger(port)||port<1024||port>65535)throw Error('Puerto de pruebas inválido');
module.exports={port,baseURL:'http://127.0.0.1:'+port,localhost:'http://localhost:'+port};
