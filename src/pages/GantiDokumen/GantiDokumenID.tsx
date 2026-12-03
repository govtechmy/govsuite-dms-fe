import { useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import { getRecordInfo } from '@/services/getRecordInfo.svc'
import { Callout, CalloutContent, CalloutTitle } from '@govtechmy/myds-react/callout'

export default function GantiDokumenIDPage() {
  const params = useParams()
  const documentID = params.GantiDokumenID
  const [documentData, setDocumentData] = useState<unknown>(null)
  const [recordError, setRecordError] = useState<string | null>(null)

  useEffect(() => {
    const loadDocument = async () => {
      setDocumentData(null)
      setRecordError(null)
      if (!documentID) {
        return setRecordError('Tiada Dokumen ID')
      }

      try {
        const result = await getRecordInfo(documentID)
        if (!result.data) {
          return setRecordError('Data tidak ditemui')
        }
        setDocumentData(result.data)
      } catch (error) {
        console.error('Error fetching documents:', error)
        setRecordError('Gagal memuatkan maklumat')
      }
    }

    loadDocument()
  }, [documentID])

  return (
    <div>
      {recordError && (
        <Callout variant="danger">
          <CalloutTitle>Ralat Memuatkan Dokumen</CalloutTitle>
          <CalloutContent>{recordError}</CalloutContent>
        </Callout>
      )}
      <h1>Ganti Dokumen Content</h1>
      <div id="ganti-param">
        <p>Param:</p>
        <p>{JSON.stringify(params)}</p>
        <p>{documentID}</p>
        <br />
      </div>
      <div id="ganti-data">
        <p>Data:</p>
        <p>{documentData ? JSON.stringify(documentData) : '-'}</p>
      </div>
    </div>
  )
}
