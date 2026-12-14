import { describe, expect, it } from 'vitest';
import { kumpulanArasDaripadaKod } from './kumpulanAras';

describe('kumpulanArasDaripadaKod', () => {
  it('mengumpulkan bilik asrama mengikut blok + aras', () => {
    const a = kumpulanArasDaripadaKod('130101 / BGN / ALA / 01 / B01', 'Asrama Lelaki Blok A Aras 1 Bilik 01');
    const b = kumpulanArasDaripadaKod('130101/BGN/ALA/01/B02', 'Asrama Lelaki Blok A Aras 1 Bilik 02');
    expect(a).toEqual({ kunci: '130101/BGN/ALA/01', nama: 'Asrama Lelaki Blok A Aras 1' });
    expect(b?.kunci).toBe(a?.kunci);
  });

  it('membezakan aras dan blok', () => {
    const aras2 = kumpulanArasDaripadaKod('130101 / BGN / ALA / 02 / B01', 'Asrama Lelaki Blok A Aras 2 Bilik 01');
    expect(aras2?.kunci).toBe('130101/BGN/ALA/02');
  });

  it('tidak mengumpulkan ruang bukan asrama atau kod tidak lengkap', () => {
    expect(kumpulanArasDaripadaKod('130101 / BGN / JKM1 / 01 / B09', 'BENGKEL MESIN')).toBeNull();
    expect(kumpulanArasDaripadaKod('130101 / BGN / ALA', 'Asrama Lelaki Blok A')).toBeNull();
  });

  it('mengumpulkan bilik bernombor walaupun nama tiada perkataan asrama', () => {
    const bilik = kumpulanArasDaripadaKod(
      '130101 / BGN / ALC / 01 / B01',
      'Bilik 01',
      'ALC',
      'Aras 1'
    );
    expect(bilik).toEqual({ kunci: '130101/BGN/ALC/01', nama: 'ALC – Aras 1' });
    expect(
      kumpulanArasDaripadaKod('130101 / BGN / ALC / 02 / B01', 'BILIK 2A', 'ALC', 'Aras 2')?.kunci
    ).toBe('130101/BGN/ALC/02');
  });

  it('mengekalkan ruang utiliti berasingan kecuali bangunan kediaman', () => {
    expect(
      kumpulanArasDaripadaKod('130101 / BGN / ALC / 01 / B30', 'Bilik rekreasi', 'ALC', 'Aras 1')
    ).toBeNull();
    expect(
      kumpulanArasDaripadaKod(
        '130101 / BGN / ALC / 01 / B30',
        'Bilik rekreasi',
        'ALC',
        'Aras 1',
        true
      )
    ).toEqual({ kunci: '130101/BGN/ALC/01', nama: 'ALC – Aras 1' });
  });
});
