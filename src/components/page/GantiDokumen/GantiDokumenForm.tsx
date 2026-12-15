import { Button } from '@govtechmy/myds-react/button'
import { Input } from '@govtechmy/myds-react/input'
import { TextArea } from '@govtechmy/myds-react/textarea'
import { Tooltip, TooltipTrigger, TooltipContent } from '@govtechmy/myds-react/tooltip'
import MainHeading from '@/components/layout/MainHeading'
import SelectDropdownUnit from '@/components/page/MuatNaik/SelectDropdownUnit'
import DropdownWithSearch from '@/components/shared/DropdownWithSearch'
import SelectDropdownMyds from '@/components/shared/SelectDropdownMyds'
import { formatISODateString } from '@/utils/formatDate'
import convertPathFormat from '@/utils/convertPathFormat'
import type { DocumentDataProp } from '@/pages/GantiDokumen/GantiDokumenID'
import UploadDocument, { type FileInfo } from '@/components/shared/UploadDocument'
import validateUploadFile from '@/utils/validateUploadFile'
import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useUploadStore, type UploadState } from '@/store/UploadStore'
import { DEFAULT_MAX_FILE_SIZE_MB } from '@/services/upload.svc'

export default function GantiDokumenForm({
  documentData,
  requiredMetadata,
  additionalMetadata,
  dropdownUnit,
  profileDocument,
  accessLevel,
  onSubmit,
}: DocumentDataProp) {
  const params = useParams()
  const navigate = useNavigate()

  // Document Field
  const existingFile: FileInfo | null = documentData
    ? {
        path: documentData.filePath,
        type: documentData.fileType,
        extension: documentData.fileExtension,
        sizeMb: documentData.fileSize,
        name: documentData.fileName,
      }
    : null

  // Upload new document
  const acceptedFileTypes = '.pdf'
  const setSelectedFile = useUploadStore((state) => state.setSelectedFile)
  const [uploadState, setUploadState] = useState<UploadState>(1)
  const [uploadErrorMessage, setUploadErrorMessage] = useState('')

  // The upload store is shared with Muat Naik, so clear any file left over from that page
  useEffect(() => {
    setSelectedFile(null)
  }, [setSelectedFile])

  const handleFileUploadChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    if (!file) {
      return
    }

    const validationError = validateUploadFile(file, acceptedFileTypes, DEFAULT_MAX_FILE_SIZE_MB)
    if (validationError) {
      setUploadState(4)
      setUploadErrorMessage(validationError)
      setSelectedFile(null)
      event.target.value = ''
      return
    }

    setUploadErrorMessage('')
    setSelectedFile({
      name: file.name,
      size: file.size,
      type: file.type,
      rawFile: file,
      body: {
        fileName: file.name.split('.')[0],
        originalFileName: file.name,
        fileType: file.type,
        fileSize: file.size,
        fileExtension: file.name.split('.').pop() || '',
      },
    })
    setUploadState(3)
  }

  const handleResetClick = () => {
    setUploadState(1)
    setUploadErrorMessage('')
    setSelectedFile(null)
  }

  // Metadata
  const requiredMetadataFields = []
  for (const field of requiredMetadata) {
    requiredMetadataFields.push(
      <div className="flex flex-col gap-1.5" key={field.key ?? field.title}>
        <div className="flex">
          {field.title} {field.required && <div className="text-txt-danger">*</div>}
        </div>
        <Input
          disabled
          readOnly
          value={field.type === 'date' ? formatISODateString(field.value, 'ms') : field.value}
        />
      </div>
    )
  }

  const additionalMetadataFields = []
  for (const field of additionalMetadata) {
    additionalMetadataFields.push(
      <div className="flex flex-col gap-1.5" key={field.key ?? field.title}>
        <div className="flex">
          {field.title} {field.required && <div className="text-txt-danger">*</div>}
        </div>
        <Input
          disabled
          readOnly
          value={field.type === 'date' ? formatISODateString(field.value, 'ms') : field.value}
        />
      </div>
    )
  }

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <MainHeading>Ganti Dokumen</MainHeading>
        {/* Comment Set Semula Button */}
        {/* <Button variant="default-outline" className="gap-2">
          <ReloadIcon />
          <div>Set Semula</div>
        </Button> */}
      </div>
      <div className="flex flex-col gap-6 text-body-md font-medium font-body text-txt-black-700">
        <div className="flex flex-col gap-3 max-w-[460px]">
          <div className="flex flex-col gap-1.5">
            <div>Lokasi Folder</div>
            {/* rtl + truncate puts the ellipsis at the start, keeping the deepest folder visible */}
            <div dir="rtl" className="truncate text-left font-normal text-txt-black-500">
              <span dir="ltr">
                {convertPathFormat(
                  documentData.filePath.slice(0, documentData.filePath.lastIndexOf('/'))
                )}
              </span>
            </div>
          </div>
          <div className="flex flex-col gap-1.5">
            <Tooltip>
              <TooltipTrigger className="flex">Pilih Profil Dokumen bagi Unit</TooltipTrigger>
              <TooltipContent>Dokumen akan diluluskan oleh Pelulus Unit ini</TooltipContent>
            </Tooltip>
            <SelectDropdownUnit
              dropdownUnits={dropdownUnit}
              selectedUnit={documentData.unitId}
              disabled
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <div className="flex">Profil Dokumen</div>
            <DropdownWithSearch
              options={profileDocument.map((item) => ({
                value: item.documentProfileCode,
                label: item.documentProfile,
              }))}
              value={documentData.documentProfileCode}
              onValueChange={() => {}}
              className="w-full font-normal"
              disabled
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <div className="flex">
              Tarikh Dokumen <div className="text-txt-danger">*</div>
            </div>
            {/* MYDS DatePicker can't be fully disabled, so the locked date shows as a text Input.
                When this becomes editable, switch back to DatePicker below. */}
            <Input
              disabled
              readOnly
              value={
                documentData.recordDate
                  ? formatISODateString(documentData.recordDate.toString(), 'ms')
                  : ''
              }
            />
            {/* <DatePicker
              locale="ms"
              formatStr="dd MMMM yyy"
              placeholder="Pilih Tarikh"
              value={selectedRecordDate}
              onValueChange={setSelectedRecordDate}
            /> */}
          </div>
          <div className="flex flex-col gap-1.5">
            <div className="flex">Tahap Keselamatan</div>
            <SelectDropdownMyds
              accessLevel={accessLevel}
              selectedAccessLevel={
                accessLevel.find(
                  (item) =>
                    item.code === documentData.accessLevel ||
                    item.codeName === documentData.accessLevel
                )?.codeName ?? documentData.accessLevel
              }
              disabled
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <div>Ringkasan (Pilihan)</div>
            <TextArea disabled readOnly value={documentData.recordDescription} />
          </div>
          <div className="flex flex-col gap-1.5">
            <div>Tempoh Simpanan</div>
            <Input disabled readOnly value={documentData.retentionPeriod} />
          </div>
        </div>
        {/* Document */}
        <div className="flex flex-col gap-1.5">
          <UploadDocument
            handleFileUploadChange={handleFileUploadChange}
            handleResetClick={handleResetClick}
            handleDisabledButton={() => false}
            uploadState={uploadState}
            fileType={acceptedFileTypes}
            uploadErrorMessage={uploadErrorMessage}
            lastUploadedFile={existingFile}
            draftStatus
          />
        </div>
        {/* Required Metadata */}
        <div className="flex flex-col gap-3">
          <div className="text-body-md font-semibold font-body text-txt-black-900">Metadata</div>
          {requiredMetadataFields}
        </div>
        {/* Additional Metadata */}
        <div className="flex flex-col gap-3">
          <div className="text-body-md font-semibold font-body text-txt-black-900">
            Metadata Tambahan
          </div>
          {additionalMetadataFields}
        </div>
        <div className="flex flex-col gap-1.5">
          <div>Versi</div>
          <Input disabled readOnly value={documentData.version} />
        </div>
      </div>
      <div className="flex flex-wrap justify-end gap-2">
        <Button
          variant="default-outline"
          onClick={() =>
            navigate(`/${params.lang ?? 'ms'}/katalog-dokumen/${params.GantiDokumenID}`)
          }
        >
          Batal
        </Button>
        <Button onClick={onSubmit} disabled={uploadState !== 3}>
          Simpan dan Ganti
        </Button>
      </div>
    </>
  )
}
