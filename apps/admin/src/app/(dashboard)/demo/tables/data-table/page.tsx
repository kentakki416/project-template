import { Metadata } from "next"
import React from "react"

import DataTableExample from "@/components/demo/example/DataTableExample"
import ComponentCard from "@/components/layout/ComponentCard"
import PageBreadcrumb from "@/components/layout/PageBreadCrumb"

export const metadata: Metadata = {
  title: "Data Table",
}

/**
 * TailAdmin のデモの Data Table の画面。client モードの DataTable の見本（DataTableExample）をカードに入れて表示する
 */
export default function DataTablePage() {
  return (
    <div>
      <PageBreadcrumb pageTitle="Data Table" />
      <ComponentCard title="Data Table（client モード）">
        <DataTableExample />
      </ComponentCard>
    </div>
  )
}
