import { AvisoDeChoque as AvisoDeChoque_3290e69a501f98de6b2cdebbf523f2d9 } from '../../../campos/AvisoDeChoque'
import { SinDiferencias as SinDiferencias_c291dd765c89f6b5c8ad7b0ca27c6fce } from '../../../campos/SinDiferencias'
import { RscEntryLexicalCell as RscEntryLexicalCell_44fe37237e0ebf4470c9990d8cb7b07e } from '@payloadcms/richtext-lexical/rsc'
import { RscEntryLexicalField as RscEntryLexicalField_44fe37237e0ebf4470c9990d8cb7b07e } from '@payloadcms/richtext-lexical/rsc'
import { LexicalDiffComponent as LexicalDiffComponent_44fe37237e0ebf4470c9990d8cb7b07e } from '@payloadcms/richtext-lexical/rsc'
import { FixedToolbarFeatureClient as FixedToolbarFeatureClient_e70f5e05f09f93e00b997edb1ef0c864 } from '@payloadcms/richtext-lexical/client'
import { HeadingFeatureClient as HeadingFeatureClient_e70f5e05f09f93e00b997edb1ef0c864 } from '@payloadcms/richtext-lexical/client'
import { LinkFeatureClient as LinkFeatureClient_e70f5e05f09f93e00b997edb1ef0c864 } from '@payloadcms/richtext-lexical/client'
import { OrderedListFeatureClient as OrderedListFeatureClient_e70f5e05f09f93e00b997edb1ef0c864 } from '@payloadcms/richtext-lexical/client'
import { UnorderedListFeatureClient as UnorderedListFeatureClient_e70f5e05f09f93e00b997edb1ef0c864 } from '@payloadcms/richtext-lexical/client'
import { BoldFeatureClient as BoldFeatureClient_e70f5e05f09f93e00b997edb1ef0c864 } from '@payloadcms/richtext-lexical/client'
import { ParagraphFeatureClient as ParagraphFeatureClient_e70f5e05f09f93e00b997edb1ef0c864 } from '@payloadcms/richtext-lexical/client'
import { CampoFotos as CampoFotos_52e1f2d346a81bd90aa0fc43618ed563 } from '../../../fotos/CampoFotos'
import { CampoArchivos as CampoArchivos_8fdd5557b2ddd5da746fe039522f36c3 } from '../../../campos/CampoArchivos'
import { SubirFotosEnLista as SubirFotosEnLista_261e4c075ee17db98cf968e0feee9a69 } from '../../../fotos/SubirFotos'
import { NoAutorizaImagenes as NoAutorizaImagenes_9771cf377ba16f59cf0b804af5fb8a5e } from '../../../solicitudes/Avisos'
import { VerIban as VerIban_b35ed6eb7d826d4e2ada00ba30fcdff8 } from '../../../solicitudes/VerIban'
import { CeldaImagenes as CeldaImagenes_9771cf377ba16f59cf0b804af5fb8a5e } from '../../../solicitudes/Avisos'
import { AvisoSolicitudes as AvisoSolicitudes_9771cf377ba16f59cf0b804af5fb8a5e } from '../../../solicitudes/Avisos'
import { EspacioUsado as EspacioUsado_c7773b14828bd445f9b3c5234592b31c } from '../../../fotos/EspacioUsado'
import { BotonGoogle as BotonGoogle_f6de6d9ecc5a7727fc100dbf44ec0f97 } from '../../../acceso/BotonGoogle'
import { CollectionCards as CollectionCards_f9c02e79a4aed9a3924487c0cd4cafb1 } from '@payloadcms/next/rsc'
import { VercelBlobClientUploadHandler as VercelBlobClientUploadHandler_16c82c5e25f430251a3e3ba57219ff4e } from '@payloadcms/storage-vercel-blob/client'

/** @type import('payload').ImportMap */
export const importMap = {
  "/campos/AvisoDeChoque#AvisoDeChoque": AvisoDeChoque_3290e69a501f98de6b2cdebbf523f2d9,
  "/campos/SinDiferencias#SinDiferencias": SinDiferencias_c291dd765c89f6b5c8ad7b0ca27c6fce,
  "@payloadcms/richtext-lexical/rsc#RscEntryLexicalCell": RscEntryLexicalCell_44fe37237e0ebf4470c9990d8cb7b07e,
  "@payloadcms/richtext-lexical/rsc#RscEntryLexicalField": RscEntryLexicalField_44fe37237e0ebf4470c9990d8cb7b07e,
  "@payloadcms/richtext-lexical/rsc#LexicalDiffComponent": LexicalDiffComponent_44fe37237e0ebf4470c9990d8cb7b07e,
  "@payloadcms/richtext-lexical/client#FixedToolbarFeatureClient": FixedToolbarFeatureClient_e70f5e05f09f93e00b997edb1ef0c864,
  "@payloadcms/richtext-lexical/client#HeadingFeatureClient": HeadingFeatureClient_e70f5e05f09f93e00b997edb1ef0c864,
  "@payloadcms/richtext-lexical/client#LinkFeatureClient": LinkFeatureClient_e70f5e05f09f93e00b997edb1ef0c864,
  "@payloadcms/richtext-lexical/client#OrderedListFeatureClient": OrderedListFeatureClient_e70f5e05f09f93e00b997edb1ef0c864,
  "@payloadcms/richtext-lexical/client#UnorderedListFeatureClient": UnorderedListFeatureClient_e70f5e05f09f93e00b997edb1ef0c864,
  "@payloadcms/richtext-lexical/client#BoldFeatureClient": BoldFeatureClient_e70f5e05f09f93e00b997edb1ef0c864,
  "@payloadcms/richtext-lexical/client#ParagraphFeatureClient": ParagraphFeatureClient_e70f5e05f09f93e00b997edb1ef0c864,
  "/fotos/CampoFotos#CampoFotos": CampoFotos_52e1f2d346a81bd90aa0fc43618ed563,
  "/campos/CampoArchivos#CampoArchivos": CampoArchivos_8fdd5557b2ddd5da746fe039522f36c3,
  "/fotos/SubirFotos#SubirFotosEnLista": SubirFotosEnLista_261e4c075ee17db98cf968e0feee9a69,
  "/solicitudes/Avisos#NoAutorizaImagenes": NoAutorizaImagenes_9771cf377ba16f59cf0b804af5fb8a5e,
  "/solicitudes/VerIban#VerIban": VerIban_b35ed6eb7d826d4e2ada00ba30fcdff8,
  "/solicitudes/Avisos#CeldaImagenes": CeldaImagenes_9771cf377ba16f59cf0b804af5fb8a5e,
  "/solicitudes/Avisos#AvisoSolicitudes": AvisoSolicitudes_9771cf377ba16f59cf0b804af5fb8a5e,
  "/fotos/EspacioUsado#EspacioUsado": EspacioUsado_c7773b14828bd445f9b3c5234592b31c,
  "/acceso/BotonGoogle#BotonGoogle": BotonGoogle_f6de6d9ecc5a7727fc100dbf44ec0f97,
  "@payloadcms/next/rsc#CollectionCards": CollectionCards_f9c02e79a4aed9a3924487c0cd4cafb1,
  "@payloadcms/storage-vercel-blob/client#VercelBlobClientUploadHandler": VercelBlobClientUploadHandler_16c82c5e25f430251a3e3ba57219ff4e
}
