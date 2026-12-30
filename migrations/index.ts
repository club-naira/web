import * as migration_20261230_105425_inicial from './20261230_105425_inicial';

export const migrations = [
  {
    up: migration_20261230_105425_inicial.up,
    down: migration_20261230_105425_inicial.down,
    name: '20261230_105425_inicial'
  },
];
