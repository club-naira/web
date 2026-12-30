import {
  BoldFeature,
  FixedToolbarFeature,
  HeadingFeature,
  LinkFeature,
  OrderedListFeature,
  ParagraphFeature,
  UnorderedListFeature,
  lexicalEditor,
} from '@payloadcms/richtext-lexical'
import type { RichTextField } from 'payload'

export const campoTexto = ({ required = false } = {}): RichTextField => ({
  name: 'texto',
  type: 'richText',
  label: 'Texto',
  required,
  editor: lexicalEditor({
    features: [
      ParagraphFeature(),
      BoldFeature(),
      UnorderedListFeature(),
      OrderedListFeature(),
      LinkFeature({ enabledCollections: [] }),
      HeadingFeature({ enabledHeadingSizes: ['h3'] }),
      FixedToolbarFeature(),
    ],
  }),
})
