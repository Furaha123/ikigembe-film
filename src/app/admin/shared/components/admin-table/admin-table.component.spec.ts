import { SimpleChange } from '@angular/core';
import { AdminTableComponent } from './admin-table.component';

describe('AdminTableComponent state', () => {
  let table: AdminTableComponent;
  beforeEach(() => { table = new AdminTableComponent(); });

  it('recomputes an active search when searchable columns change', () => {
    table.data = [{ id: 1, name: 'Alice', email: 'bob@example.com' }];
    table.columns = [{ key: 'name', label: 'Name' }];
    table.ngOnChanges({ data: new SimpleChange(null, table.data, true), columns: new SimpleChange(null, table.columns, true) });
    table.onSearch('bob');
    expect(table.totalRows()).toBe(0);
    table.columns = [{ key: 'email', label: 'Email' }];
    table.ngOnChanges({ columns: new SimpleChange(null, table.columns, false) });
    expect(table.totalRows()).toBe(1);
  });

  it('clamps navigation and resets pagination when data is replaced', () => {
    table.data = Array.from({ length: 25 }, (_, id) => ({ id }));
    table.ngOnChanges({ data: new SimpleChange(null, table.data, true) });
    table.goToPage(99);
    expect(table.currentPage()).toBe(3);
    table.data = [];
    table.ngOnChanges({ data: new SimpleChange(null, [], false) });
    expect(table.currentPage()).toBe(1);
    expect(table.rangeStart()).toBe(0);
    expect(table.pagedRows()).toEqual([]);
  });

  it('preserves row identity across object replacements', () => {
    expect(table.trackRow({ id: 42 })).toBe(table.trackRow({ id: 42 }));
    table.rowKey = 'uuid';
    expect(table.trackRow({ uuid: 'record' })).toBe('record');
  });
});
