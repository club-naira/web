import { notFound } from 'next/navigation'

export const generateStaticParams = () => []

// Sin esto, una dirección de varios tramos que no existe saldría en inglés y sin menú.
export default function Resto() {
  notFound()
}
