import { Spinner } from '@govtechmy/myds-react/spinner'
import { useEffect, useState, useRef } from 'react'
import OccurrenceResultList from './OccurrenceResultList'
import { postExactSearch, type ExactSearchItem } from '@/services/search.svc'

export interface OccurrenceSnippet {
  before: string
  match: string
  after: string
}

export interface OccurrenceItem {
  pageNumber: number
  occurrenceInPage: number
  recordPageUrl: string
  snippet: OccurrenceSnippet | undefined
}

export interface OccurrenceSelection {
  recordId: string
  query: string
  occurrence: number
  occurrenceInPage: number
  pageNumber: number
  pageUrl: string
}

interface PageOccurrenceResultSearchProps {
  recordId: string
  query: string
  selectedOccurrence: number | null
  onOccurrenceSelect: (selection: OccurrenceSelection) => void
}

// Short leading context keeps the matched word visible in a single truncated row.
const SNIPPET_BEFORE_LENGTH = 15
const SNIPPET_AFTER_LENGTH = 40
const EXACT_SEARCH_LIMIT = 10

// Item for Occurrence
function toOccurrenceItem(item: ExactSearchItem): OccurrenceItem {
  return {
    pageNumber: item.pageNumber,
    occurrenceInPage: item.occurrenceInPage,
    recordPageUrl: item.recordPageUrl,
    snippet: toOccurrenceSnippet(item),
  }
}

// The backend already decided what matched; locate the first case-insensitive hit inside its snippet.
function toOccurrenceSnippet(item: ExactSearchItem): OccurrenceSnippet | undefined {
  const text = item.snippet.replace(/\s+/g, ' ').trim()
  const matchedText = item.matchedText.replace(/\s+/g, ' ').trim()
  if (!matchedText) return undefined

  const start = text.toLowerCase().indexOf(matchedText.toLowerCase())
  if (start === -1) return undefined

  const end = start + matchedText.length
  const beforeStart = Math.max(0, start - SNIPPET_BEFORE_LENGTH)
  const afterEnd = Math.min(text.length, end + SNIPPET_AFTER_LENGTH)

  return {
    before: `${beforeStart > 0 ? '…' : ''}${text.slice(beforeStart, start)}`,
    match: text.slice(start, end),
    after: `${text.slice(end, afterEnd)}${afterEnd < text.length ? '…' : ''}`,
  }
}

export default function PageOccurrenceResultSearch({
  recordId,
  query,
  selectedOccurrence,
  onOccurrenceSelect,
}: PageOccurrenceResultSearchProps) {
  const [isLoadingPages, setIsLoadingPages] = useState(true)
  const [hasPagesError, setHasPagesError] = useState(false)
  const [totalOccurrences, setTotalOccurrences] = useState(0)
  const [occurrences, setOccurrences] = useState<OccurrenceItem[]>([])
  const [isFetching, setIsFetching] = useState(true)
  const [hasNextPage, setHasNextPage] = useState(false)
  const nextPageRef = useRef(2)
  const isRequestInFlightRef = useRef(false)
  const isMountedRef = useRef(true)

  useEffect(() => {
    isMountedRef.current = true
    return () => {
      isMountedRef.current = false
    }
  }, [])

  useEffect(() => {
    let isCancelled = false

    const fetchOccurrences = async () => {
      isRequestInFlightRef.current = true

      try {
        const response = await postExactSearch(query, recordId, 1, EXACT_SEARCH_LIMIT)
        if (isCancelled) return

        const rows = response.items.map(toOccurrenceItem)
        setOccurrences(rows)
        setTotalOccurrences(response.meta.totalItems)
        setHasNextPage(response.meta.hasNextPage)
        nextPageRef.current = 2

        const firstRow = rows[0]
        if (firstRow) {
          onOccurrenceSelect({
            recordId,
            query,
            occurrence: 1,
            occurrenceInPage: firstRow.occurrenceInPage,
            pageNumber: firstRow.pageNumber,
            pageUrl: firstRow.recordPageUrl,
          })
        }
      } catch {
        if (!isCancelled) setHasPagesError(true)
      } finally {
        isRequestInFlightRef.current = false
        if (!isCancelled) {
          setIsFetching(false)
          setIsLoadingPages(false)
        }
      }
    }

    void fetchOccurrences()

    return () => {
      isCancelled = true
    }
  }, [recordId, query, onOccurrenceSelect])

  // Load the next page when the list is scrolled near the bottom
  const handleLazyLoad = async () => {
    if (!hasNextPage || isRequestInFlightRef.current) return

    isRequestInFlightRef.current = true
    setIsFetching(true)
    setHasPagesError(false)

    try {
      const response = await postExactSearch(
        query,
        recordId,
        nextPageRef.current,
        EXACT_SEARCH_LIMIT
      )
      if (!isMountedRef.current) return

      const rows = response.items.map(toOccurrenceItem)
      setOccurrences((previous) => [...previous, ...rows])
      setHasNextPage(response.meta.hasNextPage)
      nextPageRef.current += 1
    } catch {
      if (isMountedRef.current) setHasPagesError(true)
    } finally {
      isRequestInFlightRef.current = false
      if (isMountedRef.current) setIsFetching(false)
    }
  }

  // Occurrences are numbered from 1 in list order, so the row sits at index occurrence - 1.
  const handleOccurrenceSelect = (occurrence: number) => {
    const row = occurrences[occurrence - 1]
    if (!row) return

    onOccurrenceSelect({
      recordId,
      query,
      occurrence,
      occurrenceInPage: row.occurrenceInPage,
      pageNumber: row.pageNumber,
      pageUrl: row.recordPageUrl,
    })
  }

  return (
    <div className="flex w-full flex-col gap-3 lg:min-h-0 lg:flex-1">
      <div className="flex items-center gap-2 justify-between">
        <p className="text-body-md font-semibold text-txt-black-900">
          {isLoadingPages || hasPagesError
            ? 'Perkataan Ditemui'
            : `${totalOccurrences} Perkataan Ditemui`}
        </p>
        {isFetching && (
          <div className="pr-3">
            <Spinner size="small" />
          </div>
        )}
      </div>

      <OccurrenceResultList
        occurrences={occurrences}
        isFetching={isFetching}
        hasError={hasPagesError}
        selectedOccurrence={selectedOccurrence}
        onOccurrenceSelect={handleOccurrenceSelect}
        searchText={query}
        onLazyLoad={() => void handleLazyLoad()}
      />
    </div>
  )
}
