import { Button } from '@govtechmy/myds-react/button'
import { ReloadIcon } from '@govtechmy/myds-react/icon'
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

export default function GantiDokumenForm({
  documentData,
  dropdownUnit,
  profileDocument,
  accessLevel,
}: DocumentDataProp) {
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <MainHeading>Ganti Dokumen</MainHeading>
        <Button variant="default-outline" className="gap-2">
          <ReloadIcon />
          <div>Set Semula</div>
        </Button>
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
          {/* <UploadDocument
            handleFileUploadChange={() => {}}
            handleResetClick={() => {}}
            handleDisabledButton={() => false}
            uploadState={1}
            fileType=".docx,.pdf"
          /> */}
        </div>
        {/* Required Metadata */}

        <div className="flex flex-col gap-1.5">
          <div>Versi</div>
          <Input disabled readOnly value={documentData.version} />
        </div>
      </div>
      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="primary-outline">Simpan Draf</Button>
      </div>
    </>
  )
}

//  <div className="flex flex-col gap-3">
//           <div className="text-body-md font-semibold font-body text-txt-black-900">Metadata</div>
//           {/* Dynamic Metadata required */}
//           {metaDataRequired.map((field) => (
//             <div className="flex flex-col gap-1.5" key={field.key}>
//               <div className="flex">
//                 {field.title} {field.required && <div className="text-txt-danger">*</div>}
//               </div>
//               <Controller
//                 name={`requiredMetadataValues.${field.key}` as const}
//                 control={form.control}
//                 render={({ field: metadataField }) => {
//                   // MYDS DatePicker can't be fully disabled, so locked dates show as a text Input.
//                   // When this becomes editable, switch back to DatePicker (see MuatNaikDokumenForm)
//                   // and keep Nama Pewujud (NAMA_PEWUJUD) locked.
//                   // const isCreatorField = normalizeMetadataKey(field.key) === 'NAMA_PEWUJUD'
//                   return field.type === 'date' ? (
//                     <Input
//                       disabled
//                       readOnly
//                       value={formatISODateString(metadataField.value || '', 'ms')}
//                     />
//                   ) : (
//                     // <DatePicker
//                     //   locale="ms"
//                     //   formatStr="dd MMMM yyy"
//                     //   placeholder="Pilih Tarikh"
//                     //   value={parseDateValue(metadataField.value || '')}
//                     //   onValueChange={(date) => {
//                     //     const nextValue = date ? formatDateValue(date) : ''
//                     //     metadataField.onChange(nextValue)
//                     //   }}
//                     // />
//                     <Input
//                       type="text"
//                       value={metadataField.value || ''}
//                       onChange={(event) => {
//                         metadataField.onChange(event.target.value)
//                       }}
//                       disabled
//                       readOnly
//                       // disabled={isCreatorField}
//                       // readOnly={isCreatorField}
//                     />
//                   )
//                 }}
//               />
//               {requiredMetadataErrors?.[field.key]?.message && (
//                 <div className="text-body-sm text-danger-700">
//                   {requiredMetadataErrors?.[field.key]?.message}
//                 </div>
//               )}
//             </div>
//           ))}
//         </div>
//         {/* Additional Metadata */}
//         <div className="flex flex-col gap-3">
//           <div className="text-body-md font-semibold font-body text-txt-black-900">
//             Metadata Tambahan
//           </div>
//           {/* Dynamic Metadata additional */}
//           {metaDataAdditional.map((field) => (
//             <div className="flex flex-col gap-1.5" key={field.key}>
//               <div className="flex">
//                 {field.title} {field.required && <div className="text-txt-danger">*</div>}
//               </div>
//               <Controller
//                 name={`additionalMetadataValues.${field.key}` as const}
//                 control={form.control}
//                 render={({ field: metadataField }) => {
//                   // MYDS DatePicker can't be fully disabled, so locked dates show as a text Input.
//                   // When this becomes editable, switch back to DatePicker (see MuatNaikDokumenForm).
//                   return field.type === 'date' ? (
//                     <Input
//                       disabled
//                       readOnly
//                       value={formatISODateString(metadataField.value || '', 'ms')}
//                     />
//                   ) : (
//                     // <DatePicker
//                     //   locale="ms"
//                     //   formatStr="dd MMMM yyy"
//                     //   placeholder="Pilih Tarikh"
//                     //   value={parseDateValue(metadataField.value || '')}
//                     //   onValueChange={(date) => {
//                     //     const nextValue = date ? formatDateValue(date) : ''
//                     //     metadataField.onChange(nextValue)
//                     //   }}
//                     //   />
//                     <Input
//                       type="text"
//                       value={metadataField.value || ''}
//                       onChange={(event) => {
//                         metadataField.onChange(event.target.value)
//                       }}
//                       disabled
//                       readOnly
//                     />
//                   )
//                 }}
//               />
//               {additionalMetadataErrors?.[field.key]?.message && (
//                 <div className="text-body-sm text-danger-700">
//                   {additionalMetadataErrors?.[field.key]?.message}
//                 </div>
//               )}
//             </div>
//           ))}
//         </div>
