import * as migration_20261230_105425_inicial from './20261230_105425_inicial';
import * as migration_20261230_110550_acceso from './20261230_110550_acceso';
import * as migration_20261230_112138_contenido from './20261230_112138_contenido';
import * as migration_20261230_114416_subidas from './20261230_114416_subidas';
import * as migration_20261230_131403_solicitudes from './20261230_131403_solicitudes';
import * as migration_20270101_024654_traspaso from './20270101_024654_traspaso';
import * as migration_20270101_050934_marca_de_edicion from './20270101_050934_marca_de_edicion';
import * as migration_20270101_081115_sin_bloqueos from './20270101_081115_sin_bloqueos';

export const migrations = [
  {
    up: migration_20261230_105425_inicial.up,
    down: migration_20261230_105425_inicial.down,
    name: '20261230_105425_inicial',
  },
  {
    up: migration_20261230_110550_acceso.up,
    down: migration_20261230_110550_acceso.down,
    name: '20261230_110550_acceso',
  },
  {
    up: migration_20261230_112138_contenido.up,
    down: migration_20261230_112138_contenido.down,
    name: '20261230_112138_contenido',
  },
  {
    up: migration_20261230_114416_subidas.up,
    down: migration_20261230_114416_subidas.down,
    name: '20261230_114416_subidas',
  },
  {
    up: migration_20261230_131403_solicitudes.up,
    down: migration_20261230_131403_solicitudes.down,
    name: '20261230_131403_solicitudes',
  },
  {
    up: migration_20270101_024654_traspaso.up,
    down: migration_20270101_024654_traspaso.down,
    name: '20270101_024654_traspaso',
  },
  {
    up: migration_20270101_050934_marca_de_edicion.up,
    down: migration_20270101_050934_marca_de_edicion.down,
    name: '20270101_050934_marca_de_edicion',
  },
  {
    up: migration_20270101_081115_sin_bloqueos.up,
    down: migration_20270101_081115_sin_bloqueos.down,
    name: '20270101_081115_sin_bloqueos'
  },
];
