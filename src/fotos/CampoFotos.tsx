'use client'

import type { UploadFieldClientProps } from 'payload'

import { CampoArchivos } from '@/campos/CampoArchivos'

import { SubirFotos } from './SubirFotos'

export function CampoFotos(props: UploadFieldClientProps) {
  return (
    <CampoArchivos
      {...props}
      subida={(archivos) => <SubirFotos field={props.field} {...archivos} />}
    />
  )
}
