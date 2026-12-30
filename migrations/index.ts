import * as migration_20261230_105425_inicial from './20261230_105425_inicial';
import * as migration_20261230_110550_acceso from './20261230_110550_acceso';

export const migrations = [
  {
    up: migration_20261230_105425_inicial.up,
    down: migration_20261230_105425_inicial.down,
    name: '20261230_105425_inicial',
  },
  {
    up: migration_20261230_110550_acceso.up,
    down: migration_20261230_110550_acceso.down,
    name: '20261230_110550_acceso'
  },
];
