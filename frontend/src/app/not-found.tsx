import Link from 'next/link'

export default function NotFound() {
  return (
    <div className="flex flex-col items-center justify-center min-h-[60vh] text-center px-4">
      <h2 className="text-4xl font-serif font-bold mb-4">404 - Not Found</h2>
      <p className="text-muted mb-8">Could not find requested resource</p>
      <Link href="/" className="px-4 py-2 bg-orange-600 text-white rounded-md hover:bg-orange-600 transition-colors">
        Return Home
      </Link>
    </div>
  )
}
