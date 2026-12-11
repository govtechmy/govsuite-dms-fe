import { useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import { getRecordInfo } from '@/services/getRecordInfo.svc'
import { Callout, CalloutContent, CalloutTitle } from '@govtechmy/myds-react/callout'
import GantiDokumenForm from '@/components/page/GantiDokumen/GantiDokumenForm'
import RightSidePageLayoutWrapper from '@/components/layout/RightSidePageLayout'
import {
  getAccessLevels,
  getDropdownUnits,
  getProfileDocumentsByUnit,
  type AccessLevel,
  type DropdownUnit,
  type ProfileDocument,
} from '@/services/dropdown.svc'
import { getMetadata, type MetadataItem } from '@/services/metadata.svc'
import {
  replaceCancelStatusRecord,
  replaceStatusRecord,
  replaceUploadedRecord,
  requestPresignedUploadUrl,
  uploadFileToPresignedUrl,
} from '@/services/upload.svc'
import { useUploadStore } from '@/store/UploadStore'
import ProgressResultChecker, { type ProgressState } from '@/components/shared/ProgressResult'
import extractBackendError from '@/utils/extractBackendError'

export interface GantiDokumenData {
  id: string
  unit: string
  folderId: string
  definitionGroupId: string
  recordConfigId: string
  recordConfig: string
  workflowCode: string
  allowedFormat: string[]
  retentionPeriod: string
  metadataField: string[]
  metadata: Record<string, string>
  title: string
  recordId: string
  fileName: string
  filePath: string
  fileType: string
  fileExtension: string
  fileSize: number
  recordDescription: string
  recordDate: string
  unitId: string
  year: number
  accessLevel: string
  isLatest: boolean
  status: string
  version: string
  documentProfileCode: string
  documentProfileName: string
}

export interface GantiDokumenMetadata {
  value: string
  key: string
  title: string
  type: string
  required: boolean
}

export interface DocumentDataProp {
  documentData: GantiDokumenData
  requiredMetadata: MetadataItem[]
  additionalMetadata: MetadataItem[]
  dropdownUnit: DropdownUnit[]
  profileDocument: ProfileDocument[]
  accessLevel: AccessLevel[]
  onSubmit: () => Promise<void>
}

export default function GantiDokumenIDPage() {
  const params = useParams()
  const documentID = params.GantiDokumenID
  const [submissionProgress, setSubmissionProgress] = useState<ProgressState>(null)
  const [submissionError, setSubmissionError] = useState<{ code: string; message: string } | null>(
    null
  )
  const [documentData, setDocumentData] = useState<GantiDokumenData>({
    id: '',
    unit: '',
    folderId: '',
    definitionGroupId: '',
    recordConfigId: '',
    recordConfig: '',
    workflowCode: '',
    allowedFormat: [],
    retentionPeriod: '',
    metadataField: [],
    metadata: {},
    title: '',
    recordId: '',
    fileName: '',
    filePath: '',
    fileType: '',
    fileExtension: '',
    fileSize: 0,
    recordDescription: '',
    recordDate: '',
    unitId: '',
    year: 0,
    accessLevel: '',
    isLatest: false,
    status: '',
    version: '',
    documentProfileCode: '',
    documentProfileName: '',
  })
  const [requiredMetadata, setRequiredMetadata] = useState<MetadataItem[]>([])
  const [additionalMetadata, setAdditionalMetadata] = useState<MetadataItem[]>([])
  const [recordError, setRecordError] = useState<string | null>(null)
  // Dropdown
  const [dropdownUnit, setDropdownUnit] = useState<DropdownUnit[]>([])
  const [profileDocument, setProfileDocument] = useState<ProfileDocument[]>([])
  const [accessLevel, setAccessLevel] = useState<AccessLevel[]>([])
  // Select Dropdown
  const [selectedUnit, setSelectedUnit] = useState<string>('')

  // Handle submit document
  const handleSubmitDokumen = async () => {
    if (!documentID) return
    setSubmissionProgress('loading')
    let statusChanged = false
    try {
      await replaceStatusRecord(documentID)
      statusChanged = true

      // Save pdf document: request presigned URL, then upload the file to S3
      const file = useUploadStore.getState().selectedFile?.rawFile
      if (!file) {
        throw new Error('No replacement file selected')
      }

      const presignedData = await requestPresignedUploadUrl({
        fileName: file.name,
        fileType: file.type,
        fileExtension: file.name.split('.').pop() ?? '',
        fileSize: parseFloat((file.size / 1048576).toFixed(5)),
        recordConfig: documentData.definitionGroupId,
        recordDate: documentData.recordDate,
      })

      if (!presignedData.presignedUrl || !presignedData.recordId) {
        throw new Error('Invalid presigned response: missing presignedUrl or recordId')
      }

      await uploadFileToPresignedUrl({
        presignedUrl: presignedData.presignedUrl,
        file,
        fileType: file.type,
      })
      // End save pdf document

      // Merge metadata: required metadata + additional metadata
      const requiredMetadataValues: Record<string, unknown> = {}
      for (const field of requiredMetadata) {
        if (field.key) {
          requiredMetadataValues[field.key] = field.value
        }
      }

      const additionalMetadataValues: Record<string, unknown> = {}
      for (const field of additionalMetadata) {
        if (field.key) {
          additionalMetadataValues[field.key] = field.value
        }
      }

      const mergedMetadata: Record<string, unknown> = {
        ...requiredMetadataValues,
        ...additionalMetadataValues,
      }

      await replaceUploadedRecord(
        {
          recordId: presignedData.recordId,
          fileName: presignedData.fileName,
          fileType: presignedData.fileType,
          fileExtension: presignedData.fileExtension,
          fileSize: presignedData.fileSize,
          folderId: documentData.folderId,
          title: documentData.title,
          recordDescription: documentData.recordDescription,
          recordDate: documentData.recordDate,
          unitId: documentData.unitId,
          year: documentData.year,
          classification: String(mergedMetadata.KLASIFIKASI_FAIL ?? ''),
          accessLevel: documentData.accessLevel,
          metadata: mergedMetadata,
          recordConfig: documentData.recordConfig,
          reason: '',
        },
        documentData.id
      )
      setSubmissionProgress('success')
    } catch (error) {
      console.error('Error replacing documents:', error)
      const backendError = extractBackendError(error)
      setSubmissionError({
        code: backendError?.code ?? 'REPLACE_FAILED',
        message:
          backendError?.message ??
          (error instanceof Error ? error.message : 'Permintaan ganti dokumen gagal diproses.'),
      })
      setSubmissionProgress('error')

      if (statusChanged) {
        try {
          await replaceCancelStatusRecord(documentID)
        } catch (cancelError) {
          console.error('Error cancelling replace status:', cancelError)
        }
      }
    }
  }

  // Load Document
  useEffect(() => {
    const loadDocument = async () => {
      setDocumentData({
        id: '',
        unit: '',
        folderId: '',
        definitionGroupId: '',
        recordConfigId: '',
        recordConfig: '',
        workflowCode: '',
        allowedFormat: [],
        retentionPeriod: '',
        metadataField: [],
        metadata: {},
        title: '',
        recordId: '',
        fileName: '',
        filePath: '',
        fileType: '',
        fileExtension: '',
        fileSize: 0,
        recordDescription: '',
        recordDate: '',
        unitId: '',
        year: 0,
        accessLevel: '',
        isLatest: false,
        status: '',
        version: '',
        documentProfileCode: '',
        documentProfileName: '',
      })
      setRecordError(null)
      if (!documentID) {
        return setRecordError('Tiada Dokumen ID')
      }

      try {
        // Get mapped data
        const result = await getRecordInfo(documentID)
        if (!result.data) {
          return setRecordError('Data tidak ditemui')
        }

        const mappedData: GantiDokumenData = {
          id: result.data.id ?? '',
          unit: result.data.unit ?? '',
          folderId: result.data.folderId ?? '',
          definitionGroupId: result.data.definitionGroupId ?? '',
          recordConfigId: result.data.recordConfigId ?? '',
          recordConfig: result.data.recordConfig ?? '',
          workflowCode: result.data.workflowCode ?? '',
          allowedFormat: result.data.allowedFormat ?? [],
          retentionPeriod: result.data.retentionPeriod ?? '',
          metadataField: result.data.metadataField ?? [],
          metadata: result.data.metadata ?? {},
          title: result.data.title ?? '',
          recordId: result.data.recordId ?? '',
          fileName: result.data.fileName ?? '',
          filePath: result.data.filePath ?? '',
          fileType: result.data.fileType ?? '',
          fileExtension: result.data.fileExtension ?? '',
          fileSize: result.data.fileSize ?? 0,
          recordDescription: result.data.recordDescription ?? '',
          recordDate: result.data.recordDate ?? '',
          unitId: result.data.unitId ?? '',
          year: result.data.year ?? 0,
          accessLevel: result.data.accessLevel ?? '',
          isLatest: result.data.isLatest ?? false,
          status: result.data.status ?? '',
          version: result.data.version ?? '',
          documentProfileCode: result.data.documentProfileCode ?? '',
          documentProfileName: result.data.documentProfileName ?? '',
        }
        setDocumentData(mappedData)

        // Get Metadata
        const resultMetadata = await getMetadata({ recordId: documentID })
        if (!resultMetadata) {
          return setRecordError('Metadata tidak ditemui')
        }
        setRequiredMetadata(resultMetadata.requiredMetadata)
        setAdditionalMetadata(resultMetadata.additionalMetadata ?? [])

        setSelectedUnit(mappedData.unitId)
      } catch (error) {
        console.error('Error fetching documents:', error)
        setRecordError('Gagal memuatkan maklumat')
      }
    }

    loadDocument()
  }, [documentID])

  // Dropdown set
  useEffect(() => {
    const fetchDropdownUnits = async () => {
      try {
        const data = await getDropdownUnits()
        setDropdownUnit(data)
      } catch (error) {
        console.error('Error fetching dropdown units:', error)
        setDropdownUnit([])
      }
    }

    const fetchAccessLevel = async () => {
      try {
        const data = await getAccessLevels()
        setAccessLevel(data)
      } catch (error) {
        console.error('Error fetching access level:', error)
        setAccessLevel([])
      }
    }

    fetchDropdownUnits()
    fetchAccessLevel()
  }, [])

  // Dropdown Profile Document based on unit selected
  useEffect(() => {
    const fetchProfileDocuments = async () => {
      if (!selectedUnit) return
      try {
        const data = await getProfileDocumentsByUnit(selectedUnit)
        setProfileDocument(data)
      } catch (error) {
        console.error('Error fetching profile document:', error)
        setProfileDocument([])
      }
    }

    fetchProfileDocuments()
  }, [selectedUnit])

  return (
    <>
      {submissionProgress === null && (
        <div className="grid lg:grid-cols-[7fr_3fr]">
          <RightSidePageLayoutWrapper className="flex flex-col gap-6 w-full lg:shadow-card lg:pr-6">
            {recordError && (
              <Callout variant="danger">
                <CalloutTitle>Ralat Memuatkan Dokumen</CalloutTitle>
                <CalloutContent>{recordError}</CalloutContent>
              </Callout>
            )}
            <GantiDokumenForm
              documentData={documentData}
              requiredMetadata={requiredMetadata}
              additionalMetadata={additionalMetadata}
              dropdownUnit={dropdownUnit}
              profileDocument={profileDocument}
              accessLevel={accessLevel}
              onSubmit={handleSubmitDokumen}
            />
          </RightSidePageLayoutWrapper>
          <RightSidePageLayoutWrapper className="flex flex-col gap-6 w-full lg:pr-3">
            <div className="h-full">{/* Empty Right Side */}</div>
          </RightSidePageLayoutWrapper>
        </div>
      )}

      {submissionProgress !== null && (
        <div className="flex w-full h-full">
          <ProgressResultChecker
            progress={submissionProgress}
            loadingDescription="Dokumen sedang dimuat naik"
            successTitle="Berjaya Disimpan"
            successDescription="Dokumen telah berjaya diganti."
            successButtonText="Kembali Ke Katalog Dokumen"
            errorTitle="Dokumen Gagal Diganti!"
            errorDescription={
              <div className="flex flex-col gap-2 items-center justify-center">
                <div>Dokumen gagal diganti, sila cuba lagi atau hubungi pentadbir sistem.</div>
                <div className="break-words">
                  {submissionError?.code ?? 'REQUEST_FAILED'} :{' '}
                  {submissionError?.message ?? 'Permintaan ganti dokumen gagal diproses.'}
                </div>
              </div>
            }
            errorButtonText="Kembali dan Cuba Lagi"
            navigateSuccess={`/ms/katalog-dokumen/${documentID}`}
            onErrorClick={() => {
              setSubmissionError(null)
              setSubmissionProgress(null)
            }}
          />
        </div>
      )}
    </>
  )
}
