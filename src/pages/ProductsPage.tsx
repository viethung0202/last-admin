import { useState } from 'react'
import { apiRequest, useQuery } from '../lib/api'
import { formatMoney } from '../lib/format'
import { t } from '../lib/i18n'
import type { PageProps, Product, ProductStatus } from '../lib/types'

// Price cell: single price or "min – max" across variants.
function priceRange(product: Product, currency: string) {
  const prices = product.variants.map((v) => Number(v.price))
  if (prices.length === 0) return '-'
  const min = Math.min(...prices)
  const max = Math.max(...prices)
  return min === max ? formatMoney(min, currency) : `${formatMoney(min, currency)} – ${formatMoney(max, currency)}`
}

type Sort = 'newest' | 'oldest' | 'name' | 'price-asc' | 'price-desc' | 'stock-asc' | 'stock-desc'

const minPrice = (p: Product) => Math.min(...p.variants.map((v) => Number(v.price)))
const totalStock = (p: Product) => p.variants.reduce((sum, v) => sum + v.stock, 0)
const COMPARE: Record<Sort, (a: Product, b: Product) => number> = {
  newest: (a, b) => b.createdAt.localeCompare(a.createdAt),
  oldest: (a, b) => a.createdAt.localeCompare(b.createdAt),
  name: (a, b) => a.name.localeCompare(b.name, 'vi'),
  'price-asc': (a, b) => minPrice(a) - minPrice(b),
  'price-desc': (a, b) => minPrice(b) - minPrice(a),
  'stock-asc': (a, b) => totalStock(a) - totalStock(b),
  'stock-desc': (a, b) => totalStock(b) - totalStock(a),
}

// only values some product actually uses, so no filter option leads to an empty list
function uniqueBy<T extends { slug: string; name: string }>(items: T[]) {
  return [...new Map(items.map((i) => [i.slug, i])).values()].sort((a, b) =>
    a.name.localeCompare(b.name, 'vi'),
  )
}

export function ProductsPage({ store, token }: PageProps) {
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState<'ALL' | ProductStatus>('ALL')
  const [category, setCategory] = useState('')
  const [collection, setCollection] = useState('')
  const [stockFilter, setStockFilter] = useState<'' | 'in' | 'out'>('')
  const [sort, setSort] = useState<Sort>('newest')

  const productsQuery = useQuery<Product[]>(
    ['products', store.slug],
    () => apiRequest(`/stores/${store.slug}/products`, { token }),
    { initialData: [] },
  )

  const products = productsQuery.data
  const categories = uniqueBy(products.flatMap((p) => (p.category ? [p.category] : [])))
  const collections = uniqueBy(products.flatMap((p) => p.collections.map((c) => c.collection)))
  const filtered = products
    .filter(
      (product) =>
        product.name.toLowerCase().includes(search.trim().toLowerCase()) &&
        (statusFilter === 'ALL' || product.status === statusFilter) &&
        (!category || product.category?.slug === category) &&
        (!collection || product.collections.some((c) => c.collection.slug === collection)) &&
        (!stockFilter || (totalStock(product) > 0) === (stockFilter === 'in')),
    )
    .sort(COMPARE[sort])

  return (
    <section className="page">
      <div className="page-header">
        <h2>{t('Products')}</h2>
        <a className="btn" href="#/products/new">
          {t('Add product')}
        </a>
      </div>
      <div className="panel flush">
        <div className="toolbar">
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t('Search products')}
            aria-label={t('Search products')}
          />
          <div className="segmented">
            {(['ALL', 'ACTIVE', 'DRAFT'] as const).map((value) => (
              <button
                key={value}
                type="button"
                className={statusFilter === value ? 'selected' : ''}
                onClick={() => setStatusFilter(value)}
              >
                {value === 'ALL' ? t('All') : value === 'ACTIVE' ? t('Active') : t('Draft')}
              </button>
            ))}
          </div>
        </div>
        <div className="toolbar">
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            aria-label={t('Filter by category')}
          >
            <option value="">{t('All categories')}</option>
            {categories.map((c) => (
              <option key={c.slug} value={c.slug}>
                {c.name}
              </option>
            ))}
          </select>
          <select
            value={collection}
            onChange={(e) => setCollection(e.target.value)}
            aria-label={t('Filter by collection')}
          >
            <option value="">{t('All collections')}</option>
            {collections.map((c) => (
              <option key={c.slug} value={c.slug}>
                {c.name}
              </option>
            ))}
          </select>
          <select
            value={stockFilter}
            onChange={(e) => setStockFilter(e.target.value as typeof stockFilter)}
            aria-label={t('Filter by stock')}
          >
            <option value="">{t('Any stock')}</option>
            <option value="in">{t('In stock')}</option>
            <option value="out">{t('Out of stock')}</option>
          </select>
          <label className="toolbar-sort">
            {t('Sort')}
            <select value={sort} onChange={(e) => setSort(e.target.value as Sort)}>
              <option value="newest">{t('Newest')}</option>
              <option value="oldest">{t('Oldest')}</option>
              <option value="name">{t('Name A–Z')}</option>
              <option value="price-asc">{t('Price, low to high')}</option>
              <option value="price-desc">{t('Price, high to low')}</option>
              <option value="stock-asc">{t('Inventory, low to high')}</option>
              <option value="stock-desc">{t('Inventory, high to low')}</option>
            </select>
          </label>
        </div>
        {productsQuery.error ? <div className="notice">{productsQuery.error}</div> : null}
        <table className="data-table">
          <thead>
            <tr>
              <th>{t('Product')}</th>
              <th>{t('Status')}</th>
              <th>{t('Inventory')}</th>
              <th>{t('Category')}</th>
              <th>{t('Vendor')}</th>
              <th>{t('Price')}</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((product) => {
              const stock = totalStock(product)
              const image = product.images[0]
              return (
                <tr key={product.id} onClick={() => (location.hash = `#/products/${product.id}`)}>
                  <td>
                    <div className="product-cell">
                      {image ? (
                        <img className="thumb" src={image.url} alt={image.alt ?? ''} />
                      ) : (
                        <span className="thumb placeholder" />
                      )}
                      <a href={`#/products/${product.id}`}>{product.name}</a>
                    </div>
                  </td>
                  <td>
                    <span className={product.status === 'ACTIVE' ? 'badge success' : 'badge'}>
                      {product.status === 'ACTIVE' ? t('Active') : t('Draft')}
                    </span>
                  </td>
                  <td className={stock === 0 ? 'text-critical' : ''}>
                    {product.variants.length > 1
                      ? t('{stock} in stock for {count} variants', { stock, count: product.variants.length })
                      : t('{stock} in stock', { stock })}
                  </td>
                  <td>{product.category?.name ?? '—'}</td>
                  <td>{product.vendor ?? '—'}</td>
                  <td>{priceRange(product, store.currency)}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
        {filtered.length === 0 ? (
          <div className="empty">
            {productsQuery.isLoading
              ? t('Loading...')
              : productsQuery.data.length === 0
                ? t('No products yet. Add your first product to start selling.')
                : t('No products match your filters.')}
          </div>
        ) : null}
      </div>
    </section>
  )
}
