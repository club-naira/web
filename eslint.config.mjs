import coreWebVitals from 'eslint-config-next/core-web-vitals'
import typescript from 'eslint-config-next/typescript'

const eslintConfig = [
  ...coreWebVitals,
  ...typescript,
  {
    ignores: [
      '.next/',
      'propuestas/',
      '.superpowers/',
      'migrations/',
      'src/payload-types.ts',
      'src/app/(payload)/panel/importMap.js',
    ],
  },
]

export default eslintConfig
