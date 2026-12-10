# Çevrimdışı konum dizini

`city-starter-places.json` seçili şehirlerin müze ve konaklama kayıtlarını aynı lisansla içerir. `scripts/build-city-starters.py` dosyasında listelenen ülke arşivlerini [GeoNames döküm klasöründen](https://download.geonames.org/export/dump/) indir. `python scripts/build-city-starters.py <arşiv-klasörü>` ile bu kayıtları yenileyebilirsin.

`geonames-index.json` ülke ve tarihî nokta kayıtlarını, `geonames-cities.json` şehir ve ilçe dizinini içerir. İki dosya da [GeoNames](https://www.geonames.org/export/) verilerinden üretilir. GeoNames verileri Creative Commons Atıf lisansıyla yayımlanır. Roamly şehir adlarını aramaya uygun biçime dönüştürür, bazı Türkçe adları ekler ve tarihî noktaları uygulamanın yer türleriyle eşleştirir.

[Döküm klasöründen](https://download.geonames.org/export/dump/) `cities15000.zip` ve `TR.zip` arşivlerini indirip aç. `cities15000.txt` ve `TR.txt` dosyalarıyla birlikte `countryInfo.txt` ve `admin1CodesASCII.txt` dosyalarını aynı klasöre koy.

Proje kökünde `node scripts/build-search-catalog.mjs <veri-klasörü>` çalıştır. Ülke kayıtları başkent koordinatını kullanır. Türkiye seçeneği uygulamadaki ülke görünümüne açılır.
