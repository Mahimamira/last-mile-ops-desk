"use client"
// One table for every list in the desk (same pattern as the shadcn dashboard table):
// sortable headers, a search box, pagination and an optional click-to-open row.
import { useState } from "react"
import {
  columnFilteringFeature, columnVisibilityFeature, createFilteredRowModel, createPaginatedRowModel, createSortedRowModel, FlexRender,
  globalFilteringFeature, rowPaginationFeature, rowSortingFeature, tableFeatures, useTable,
  type ColumnDef, type SortingState,
} from "@tanstack/react-table"

// TanStack Table v9: declare the features this table uses.
export const features = tableFeatures({
  columnFilteringFeature, columnVisibilityFeature, globalFilteringFeature, rowPaginationFeature, rowSortingFeature,
  filteredRowModel: createFilteredRowModel(), paginatedRowModel: createPaginatedRowModel(), sortedRowModel: createSortedRowModel(),
})
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Col<T extends object> = ColumnDef<typeof features, T, any>
import { ArrowDownIcon, ArrowUpDownIcon, ArrowUpIcon, ChevronLeftIcon, ChevronRightIcon, SearchIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"

export function DataTable<T extends object>({
  columns, data, onRowClick, searchPlaceholder = "Search…", pageSize = 15, toolbar, testId, rowTestId, empty = "Nothing here.", searchText,
}: {
  columns: Col<T>[]; data: T[]; onRowClick?: (row: T) => void; searchPlaceholder?: string; pageSize?: number
  toolbar?: React.ReactNode; testId?: string; rowTestId?: (row: T) => string; empty?: string
  /** Text the search box matches against, for fields that are not their own column (for example AWB or city). */
  searchText?: (row: T) => string
}) {
  const [sorting, setSorting] = useState<SortingState>([])
  const [globalFilter, setGlobalFilter] = useState("")
  const [pagination, setPagination] = useState({ pageIndex: 0, pageSize })
  const table = useTable({
    features, data, columns, state: { sorting, globalFilter, pagination },
    onSortingChange: setSorting, onGlobalFilterChange: setGlobalFilter, onPaginationChange: setPagination,
    globalFilterFn: (row, columnId, value) => {
      const needle = String(value).toLowerCase()
      if (String(row.getValue(columnId) ?? "").toLowerCase().includes(needle)) return true
      return searchText ? searchText(row.original).toLowerCase().includes(needle) : false
    },
  })
  const rows = table.getRowModel().rows
  const filtered = table.getFilteredRowModel().rows.length

  return (
    <div className="flex flex-col gap-3" data-testid={testId}>
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-full max-w-xs">
          <SearchIcon className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={globalFilter} onChange={(e) => setGlobalFilter(e.target.value)} placeholder={searchPlaceholder} className="pl-8" data-testid="table-search" />
        </div>
        {toolbar}
        <span className="ml-auto text-sm text-muted-foreground" data-testid="row-count">{filtered.toLocaleString("en-IN")} rows</span>
      </div>
      <div className="overflow-hidden rounded-lg border bg-card">
        <Table>
          <TableHeader className="bg-muted/60">
            {table.getHeaderGroups().map((hg) => (
              <TableRow key={hg.id}>
                {hg.headers.map((h) => {
                  const sorted = h.column.getIsSorted()
                  return (
                    <TableHead key={h.id} className="whitespace-nowrap">
                      {h.isPlaceholder ? null : h.column.getCanSort() ? (
                        <button className="inline-flex items-center gap-1 hover:text-foreground" onClick={h.column.getToggleSortingHandler()}>
                          <FlexRender header={h} />
                          {sorted === "asc" ? <ArrowUpIcon className="size-3.5" /> : sorted === "desc" ? <ArrowDownIcon className="size-3.5" /> : <ArrowUpDownIcon className="size-3.5 opacity-40" />}
                        </button>
                      ) : <FlexRender header={h} />}
                    </TableHead>
                  )
                })}
              </TableRow>
            ))}
          </TableHeader>
          <TableBody>
            {rows.length ? rows.map((row) => (
              <TableRow
                key={row.id}
                onClick={onRowClick ? () => onRowClick(row.original) : undefined}
                className={onRowClick ? "cursor-pointer" : undefined}
                data-testid={rowTestId?.(row.original)}
              >
                {row.getVisibleCells().map((cell) => (
                  <TableCell key={cell.id} className="py-2.5"><FlexRender cell={cell} /></TableCell>
                ))}
              </TableRow>
            )) : (
              <TableRow><TableCell colSpan={columns.length} className="h-24 text-center text-muted-foreground">{empty}</TableCell></TableRow>
            )}
          </TableBody>
        </Table>
      </div>
      {table.getPageCount() > 1 && (
        <div className="flex items-center justify-end gap-2 text-sm text-muted-foreground">
          Page {pagination.pageIndex + 1} of {table.getPageCount()}
          <Button variant="outline" size="icon-sm" onClick={() => table.previousPage()} disabled={!table.getCanPreviousPage()} aria-label="Previous page"><ChevronLeftIcon /></Button>
          <Button variant="outline" size="icon-sm" onClick={() => table.nextPage()} disabled={!table.getCanNextPage()} aria-label="Next page" data-testid="next-page"><ChevronRightIcon /></Button>
        </div>
      )}
    </div>
  )
}
