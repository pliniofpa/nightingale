import { ArrowDownIcon, ArrowUpDownIcon, ArrowUpIcon } from 'lucide-react';

import { t } from '@/i18n';
import { cn } from '@/shared/utils/cn';
import type { SongSort } from '@/types/SongSort';
import type { SongSortColumn } from '@/types/SongSortColumn';

import type { SongColumn } from './song-columns';

type SongTableHeaderProps = {
  column: SongColumn;
  sort: readonly SongSort[];
  sortingDisabled: boolean;
  onSort: (column: SongSortColumn) => void;
};

export const SongTableHeader = ({
  column,
  sort,
  sortingDisabled,
  onSort,
}: SongTableHeaderProps) => {
  const sortColumn = column.sortColumn;
  const header =
    column.headerClassName === undefined ? (
      t(column.header)
    ) : (
      <span className={column.headerClassName}>{t(column.header)}</span>
    );
  if (sortColumn === undefined) {
    return <th className={column.thClassName}>{header}</th>;
  }

  const sortIndex = sort.findIndex(({ column: sortedColumn }) => sortedColumn === sortColumn);
  const activeDirection = sortIndex === -1 ? undefined : sort[sortIndex].direction;
  const priority = sortIndex + 1;
  let icon = (
    <ArrowUpDownIcon className="size-3 shrink-0 translate-y-px opacity-40" aria-hidden="true" />
  );
  if (activeDirection === 'ascending') {
    icon = <ArrowUpIcon className="size-3 shrink-0 translate-y-px" aria-hidden="true" />;
  } else if (activeDirection === 'descending') {
    icon = <ArrowDownIcon className="size-3 shrink-0 translate-y-px" aria-hidden="true" />;
  }

  return (
    <th className={column.thClassName} aria-sort={sortIndex === 0 ? activeDirection : undefined}>
      <button
        type="button"
        disabled={sortingDisabled}
        className={cn(
          'flex w-full items-center gap-0.5 text-left outline-none hover:text-foreground focus-visible:text-foreground disabled:cursor-wait',
          column.id === 'status' && 'justify-end',
        )}
        onClick={() => onSort(sortColumn)}
      >
        {header}
        <span className="inline-flex items-start" aria-hidden="true">
          {icon}
          {activeDirection && (
            <sup className="-ml-0.5 text-[0.45rem] leading-none tabular-nums">{priority}</sup>
          )}
        </span>
        {activeDirection && (
          <span className="sr-only">
            {t('library.songList.songTable.sortedValue1PriorityValue2', {
              value1: activeDirection,
              value2: priority,
            })}
          </span>
        )}
      </button>
    </th>
  );
};
