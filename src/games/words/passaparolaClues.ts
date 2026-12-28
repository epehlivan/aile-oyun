import { extraPassa } from './extraPassa';
import { normalize } from '../party/common';

export const WHEEL_LETTERS = Array.from('ABCÇDEFGHİKLMNOÖPRSŞTUÜVYZ');

export type PassaSet = 'genel' | 'cocuk' | 'gunluk';

export interface PassaClue {
  id: string;
  letter: string;
  set: PassaSet;
  clue: string;
  answer: string;
  acceptedAnswers: string[];
}

type Entry = [letter: string, clue: string, answer: string, accepted?: string[]];

const genel: Entry[] = [
  ['A', 'Türkiye Cumhuriyeti’nin başkenti hangisidir?', 'Ankara'],
  ['B', 'Güney Amerika’da bulunan, resmî dili Portekizce olan büyük ülke hangisidir?', 'Brezilya'],
  ['C', 'Sayılar yerine harf ve semboller kullanarak denklemlerle ilgilenen matematik dalı nedir?', 'Cebir'],
  ['Ç', 'Gelibolu Yarımadası’nın bulunduğu, aynı adı taşıyan boğaza sahip ilimiz hangisidir?', 'Çanakkale'],
  ['D', 'Güneş Sistemi’nde üzerinde yaşadığımız gezegen hangisidir?', 'Dünya'],
  ['E', 'Himalayalar’da bulunan, deniz seviyesinden yüksekliğiyle dünyanın en yüksek dağı hangisidir?', 'Everest', ['Everest Dağı']],
  ['F', 'Başkenti Paris olan, Eyfel Kulesi’yle tanınan ülke hangisidir?', 'Fransa'],
  ['G', 'Gezegenimizin etrafında döndüğü, sistemimizin merkezindeki yıldız nedir?', 'Güneş'],
  ['H', 'Tac Mahal’in bulunduğu Güney Asya ülkesi hangisidir?', 'Hindistan'],
  ['İ', 'Haritada çizme şekline benzeyen, başkenti Roma olan ülke hangisidir?', 'İtalya'],
  ['K', 'Peri bacaları ve sıcak hava balonlarıyla ünlü İç Anadolu bölgesimiz neresidir?', 'Kapadokya'],
  ['L', 'Big Ben ve Thames Nehri ile tanınan, Birleşik Krallık’ın başkenti neresidir?', 'Londra'],
  ['M', 'Kırmızı renginden dolayı “Kızıl Gezegen” olarak bilinen gezegen hangisidir?', 'Mars'],
  ['N', 'Mısır’dan geçerek Akdeniz’e dökülen ünlü Afrika nehri hangisidir?', 'Nil', ['Nil Nehri']],
  ['O', 'Canlıların solunumda kullandığı, kimyasal simgesi O olan gaz nedir?', 'Oksijen'],
  ['Ö', 'Sekiz bacaklı olan ve avını yakalamak için ağ ören hayvan hangisidir?', 'Örümcek'],
  ['P', 'Denizli’de beyaz travertenleriyle ünlü doğal güzelliğimiz neresidir?', 'Pamukkale', ['Pamukkale Travertenleri']],
  ['R', 'Kolezyum’un bulunduğu, İtalya’nın başkenti neresidir?', 'Roma'],
  ['S', 'Çevresindeki belirgin halkalarıyla tanınan gezegen hangisidir?', 'Satürn'],
  ['Ş', 'Bir akarsuyun yüksek bir yerden aşağıya döküldüğü yere ne denir?', 'Şelale'],
  ['T', 'Yıldızları ve gezegenleri yakından incelemek için kullanılan optik araç nedir?', 'Teleskop'],
  ['U', 'Bursa’da bulunan, kışın kayak merkezi olarak da bilinen ünlü dağ hangisidir?', 'Uludağ'],
  ['Ü', 'İç açılarının toplamı 180 derece olan en az kenarlı çokgen nedir?', 'Üçgen'],
  ['V', 'Türkiye’nin en büyük gölüne adını veren, kahvaltısıyla da ünlü ilimiz hangisidir?', 'Van'],
  ['Y', 'Cisimleri Dünya’nın merkezine doğru çeken kuvvete ne ad verilir?', 'Yerçekimi', ['Yer çekimi kuvveti']],
  ['Z', 'Çok uzun boynuyla dünyanın en uzun boylu kara hayvanı hangisidir?', 'Zürafa'],
];

const cocuk: Entry[] = [
  ['A', 'Erkeğinin yelesi olan, “ormanların kralı” diye bilinen hayvan hangisidir?', 'Aslan'],
  ['B', 'Denizlerde yaşayan, dünyanın en büyük hayvanı olarak bilinen memeli hangisidir?', 'Balina'],
  ['C', 'Sert kabuğunun içi insan beynine benzeyen kuruyemiş hangisidir?', 'Ceviz'],
  ['Ç', 'Kırmızı renkli, dış yüzeyinde minik çekirdekler bulunan tatlı meyve hangisidir?', 'Çilek'],
  ['D', 'Milyonlarca yıl önce yaşamış, bugün fosillerini bulduğumuz dev sürüngenlere ne ad verilir?', 'Dinozor'],
  ['E', 'Pamuk Prenses masalında kötü kraliçenin zehirlediği meyve hangisidir?', 'Elma'],
  ['F', 'Uzun hortumu ve büyük kulaklarıyla tanınan dev hayvan hangisidir?', 'Fil'],
  ['G', 'Yağmurdan sonra güneş açınca gökyüzünde beliren renkli yaya ne denir?', 'Gökkuşağı'],
  ['H', 'Tavşanların çok sevdiği, turuncu renkli sebze hangisidir?', 'Havuç'],
  ['İ', 'Çiftliklerde yaşayan, “möö” diyen ve bize süt veren hayvan hangisidir?', 'İnek'],
  ['K', 'Sırtında sert bir kabuk taşıyan, yavaşlığıyla bilinen hayvan hangisidir?', 'Kaplumbağa'],
  ['L', 'Sarı renkli, suyu ekşi olan narenciye hangisidir?', 'Limon'],
  ['M', 'Sarı kabuğu soyularak yenen, maymunlarla özdeşleşmiş meyve hangisidir?', 'Muz'],
  ['N', 'İçinde yüzlerce kırmızı tanecik bulunan meyve hangisidir?', 'Nar'],
  ['O', 'Çok sayıda ağacın bir arada bulunduğu geniş doğal alana ne denir?', 'Orman'],
  ['Ö', '“Vak vak” diye ses çıkaran, suda yüzmeyi seven kuş hangisidir?', 'Ördek'],
  ['P', 'Uçamayan ama çok iyi yüzen, siyah beyaz kutup kuşu hangisidir?', 'Penguen'],
  ['R', 'Programlanarak belirli işleri yapan, bazen insana benzeyen makine nedir?', 'Robot'],
  ['S', 'Ağaçlarda yaşayan, gür kuyruklu ve kış için fındık saklayan hayvan hangisidir?', 'Sincap'],
  ['Ş', 'Yağmur yağarken ıslanmamak için başımızın üstünde açtığımız eşya nedir?', 'Şemsiye'],
  ['T', 'Uzun kulakları olan, zıplayarak ilerleyen sevimli hayvan hangisidir?', 'Tavşan'],
  ['U', 'Kanatları olan ve gökyüzünde yolcu taşıyan büyük taşıt nedir?', 'Uçak'],
  ['Ü', 'Salkımlar hâlinde yetişen, kurutulmuş hâli de yenen meyve hangisidir?', 'Üzüm'],
  ['V', 'Filenin üzerinden topun elle karşı takıma gönderildiği takım sporu hangisidir?', 'Voleybol'],
  ['Y', 'Denizlerde yaşayan, zekâsı ve sudan dışarı zıplamasıyla bilinen memeli hangisidir?', 'Yunus', ['Yunus balığı']],
  ['Z', 'Siyah beyaz çizgileri olan, ata benzeyen Afrika hayvanı hangisidir?', 'Zebra'],
];

const gunluk: Entry[] = [
  ['A', 'Kapının kilidini açıp kapatmak için kullandığımız küçük eşya nedir?', 'Anahtar'],
  ['B', 'Yiyecekleri soğuk tutarak uzun süre sakladığımız mutfak aleti nedir?', 'Buzdolabı'],
  ['C', 'Paramızı ve kartlarımızı içinde taşıdığımız küçük eşya nedir?', 'Cüzdan'],
  ['Ç', 'Ayakkabı giymeden önce ayaklarımıza giydiğimiz giysi nedir?', 'Çorap'],
  ['D', 'Diş macunuyla birlikte dişlerimizi temizlemek için kullandığımız araç nedir?', 'Diş fırçası'],
  ['E', 'Un, su ve genellikle mayayla yapılan, sofralarımızın temel yiyeceği nedir?', 'Ekmek'],
  ['F', 'Kek ve börek pişirdiğimiz, içi ısıtılan mutfak aleti nedir?', 'Fırın'],
  ['G', 'Daha net görmek için gözlerimizin önüne taktığımız eşya nedir?', 'Gözlük'],
  ['H', 'Duş aldıktan sonra kurulanmak için kullandığımız kumaş eşya nedir?', 'Havlu'],
  ['İ', 'Hastalandığımızda doktorun önerisiyle kullandığımız tedavi edici madde nedir?', 'İlaç'],
  ['K', 'Çorba içerken kullandığımız sofra aracı nedir?', 'Kaşık'],
  ['L', 'Musluğun altında ellerimizi ve yüzümüzü yıkadığımız yer nedir?', 'Lavabo'],
  ['M', 'Kâğıt veya kumaş kesmek için kullanılan, iki bıçağı olan araç nedir?', 'Makas'],
  ['N', 'Yorganın üzerine geçirilen, kolayca yıkanabilen kılıfa ne denir?', 'Nevresim'],
  ['O', 'Duraklarda yolcu alıp indiren, çok sayıda kişiyi taşıyan karayolu aracı nedir?', 'Otobüs'],
  ['Ö', 'Yemek yaparken kıyafetlerimiz kirlenmesin diye önümüze taktığımız giysi nedir?', 'Önlük', ['Mutfak önlüğü']],
  ['P', 'Evin içine gün ışığı girmesini sağlayan, açılıp kapanabilen camlı bölüm nedir?', 'Pencere'],
  ['R', 'Görüntü olmadan haber ve müzik yayınlarını dinlediğimiz cihaz nedir?', 'Radyo'],
  ['S', 'Ellerimizi yıkarken suyla köpüren temizlik ürünü nedir?', 'Sabun'],
  ['Ş', 'Saçlarımızı yıkamak için kullandığımız temizlik ürünü nedir?', 'Şampuan'],
  ['T', 'Saçlarımızı düzeltmek için kullandığımız dişli eşya nedir?', 'Tarak'],
  ['U', 'Buğdayın öğütülmesiyle elde edilen, ekmek yapımında kullanılan beyaz toz nedir?', 'Un', ['Buğday unu']],
  ['Ü', 'Kıyafetlerdeki kırışıklıkları ısıyla düzeltmek için kullanılan alet nedir?', 'Ütü'],
  ['V', 'İstanbul’da Boğaz’ın iki yakası arasında denizden yolcu taşıyan gemiye ne denir?', 'Vapur'],
  ['Y', 'Uyurken başımızı üzerine koyduğumuz yumuşak eşya nedir?', 'Yastık'],
  ['Z', 'Mektubu içine koyup postayla gönderdiğimiz kâğıt kılıf nedir?', 'Zarf'],
];

export const passaSets: { id: PassaSet | 'mixed'; label: string; emoji: string }[] = [
  { id: 'mixed', label: 'Karışık', emoji: '🎲' },
  { id: 'genel', label: 'Aile & Genel Kültür', emoji: '🌍' },
  { id: 'cocuk', label: 'Çocuk Dostu', emoji: '🧸' },
  { id: 'gunluk', label: 'Günlük Hayat', emoji: '🏠' },
];

const originalPassaClues: PassaClue[] = (
  [['genel', genel], ['cocuk', cocuk], ['gunluk', gunluk]] as const
).flatMap(([set, entries]) => entries.map(([letter, clue, answer, accepted]) => ({
  id: 'passa-' + set + '-' + letter,
  letter,
  set,
  clue: letter + ' ile başlar: ' + clue,
  answer,
  acceptedAnswers: accepted ?? [],
})));

export const passaClues: PassaClue[] = [...originalPassaClues, ...extraPassa];

export function matchesPassa(guess: string, clue: Pick<PassaClue, 'answer' | 'acceptedAnswers'>): boolean {
  const g = normalize(guess).replace(/ /g, '');
  if (!g) return false;
  return [clue.answer, ...clue.acceptedAnswers].some(a => normalize(a).replace(/ /g, '') === g);
}
