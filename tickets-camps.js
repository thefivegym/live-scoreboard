/* 2027 NCAA D1 women's gymnastics ticket and camp links.
   Program records keep the researched URLs, kinds, prices, and dates.
   ticketsConfirmed and campsConfirmed are independent. Set one to true
   after that program confirms that tab's link. */
const PROGRAMS = [
  {
    "school": "Alabama",
    "conference": "SEC",
    "ticketUrl": "https://rolltide.com/sports/2016/6/10/tickets-w-gym-html",
    "ticketKind": "Season tickets",
    "price": "$60 public; $50 group of 4+; $48 faculty/staff",
    "campUrl": "https://www.alabamagymnasticscamp.com/",
    "campKind": "Camp registration",
    "campDates": "",
    "ticketsConfirmed": false,
    "campsConfirmed": true
  },
  {
    "school": "Arkansas",
    "conference": "SEC",
    "ticketUrl": "https://arkansasrazorbacks.com/sport/w-gym/tickets/",
    "ticketKind": "Season tickets",
    "price": "",
    "campUrl": "https://www.arkansasgymnasticscamp.com/",
    "campKind": "Camp registration",
    "campDates": "",
    "ticketsConfirmed": false,
    "campsConfirmed": true
  },
  {
    "school": "Auburn",
    "conference": "SEC",
    "ticketUrl": "https://auburntigers.com/tickets/gymnastics",
    "ticketKind": "Gymnastics tickets",
    "price": "",
    "campUrl": "https://www.mcwhortergymcamps.com/",
    "campKind": "Camp registration",
    "campDates": "",
    "ticketsConfirmed": false,
    "campsConfirmed": true
  },
  {
    "school": "Florida",
    "conference": "SEC",
    "ticketUrl": "https://am.ticketmaster.com/gators/buy?id=ODc5",
    "ticketKind": "Season tickets",
    "price": "",
    "campUrl": "https://floridagators.com/sports/2025/12/2/gymnastics-camps",
    "campKind": "Camp registration",
    "campDates": "",
    "ticketsConfirmed": false,
    "campsConfirmed": false
  },
  {
    "school": "Georgia",
    "conference": "SEC",
    "ticketUrl": "https://thegeorgiabulldogclub.com/ticketed-sports/gymnastics/",
    "ticketKind": "Season tickets",
    "price": "$50 plus $50 per-seat contribution (minimum)",
    "campUrl": "https://www.georgiagymnasticscamp.com/",
    "campKind": "Camp registration",
    "campDates": "Dec 12–13, 2026 (holiday camp)",
    "ticketsConfirmed": false,
    "campsConfirmed": false
  },
  {
    "school": "Kentucky",
    "conference": "SEC",
    "ticketUrl": "https://ukathletics.com/ticketing/gymnastics/",
    "ticketKind": "Season tickets",
    "price": "",
    "campUrl": "https://www.garrisongymnastics.com/",
    "campKind": "Camp registration",
    "campDates": "",
    "ticketsConfirmed": false,
    "campsConfirmed": false
  },
  {
    "school": "LSU",
    "conference": "SEC",
    "ticketUrl": "https://lsusports.net/tickets/gymnastics",
    "ticketKind": "Season tickets",
    "price": "",
    "campUrl": "https://www.lsugym.com/camps",
    "campKind": "Camp registration",
    "campDates": "June 13–15, 18–20, 21–23, 25–27 and 28–30, 2027",
    "ticketsConfirmed": false,
    "campsConfirmed": false
  },
  {
    "school": "Missouri",
    "conference": "SEC",
    "ticketUrl": "https://am.ticketmaster.com/mizzou/buy/ism/MjdHWU0=",
    "ticketKind": "Season tickets",
    "price": "",
    "campUrl": "https://www.ambushcamps.com/",
    "campKind": "Camp registration",
    "campDates": "",
    "ticketsConfirmed": false,
    "campsConfirmed": true
  },
  {
    "school": "Oklahoma",
    "conference": "SEC",
    "ticketUrl": "https://app.soonersports.com/WGYMSeasonTickets",
    "ticketKind": "Season tickets",
    "price": "",
    "campUrl": "https://www.championsgymcamp.com/",
    "campKind": "Camp registration",
    "campDates": "",
    "ticketsConfirmed": false,
    "campsConfirmed": true
  },
  {
    "school": "Illinois",
    "conference": "Big Ten",
    "ticketUrl": "https://fightingillini.com/sports/2022/4/12/tickets-home#:~:text=Men's%20%26%20Women's%20Gymnastics",
    "ticketKind": "Gymnastics tickets",
    "price": "Free admission",
    "campUrl": "https://joshnilsongymnasticscamp.totalcamps.com/About%20Us",
    "campKind": "Camp info",
    "campDates": "",
    "ticketsConfirmed": false,
    "campsConfirmed": false
  },
  {
    "school": "Iowa",
    "conference": "Big Ten",
    "ticketUrl": "https://hawkeyesports.com/ticket-office-policies#:~:text=Women's%20Gymnastics%20tickets%20are%20general%20admission",
    "ticketKind": "Ticket info",
    "price": "",
    "campUrl": "https://www.iowagymnasticscamps.com/",
    "campKind": "Camp registration",
    "campDates": "",
    "ticketsConfirmed": false,
    "campsConfirmed": true
  },
  {
    "school": "Maryland",
    "conference": "Big Ten",
    "ticketUrl": "https://umterps.com/sports/womens-gymnastics/schedule/2026#:~:text=Maryland%20gymnastics%20meets%20are%20free%20admission",
    "ticketKind": "Gymnastics tickets",
    "price": "Free admission",
    "campUrl": "https://www.marylandgymnasticscamps.com/",
    "campKind": "Camp registration",
    "campDates": "",
    "ticketsConfirmed": false,
    "campsConfirmed": true
  },
  {
    "school": "Michigan",
    "conference": "Big Ten",
    "ticketUrl": "https://mgoblue.evenue.net/events/WGSEASON",
    "ticketKind": "Season tickets",
    "price": "",
    "campUrl": "https://camps.mgoblue.com/womensgymnastics/",
    "campKind": "Camp registration",
    "campDates": "",
    "ticketsConfirmed": false,
    "campsConfirmed": true
  },
  {
    "school": "Michigan State",
    "conference": "Big Ten",
    "ticketUrl": "https://msuspartans.evenue.net/events/gymnastics",
    "ticketKind": "Gymnastics tickets",
    "price": "",
    "campUrl": "https://www.gymnasticscampsmsu.com/",
    "campKind": "Camp registration",
    "campDates": "",
    "ticketsConfirmed": false,
    "campsConfirmed": true
  },
  {
    "school": "Minnesota",
    "conference": "Big Ten",
    "ticketUrl": "https://gophersports.evenue.net/events/WGY-SEA",
    "ticketKind": "Season tickets",
    "price": "",
    "campUrl": "https://www.minnesotagymnasticscamps.com/",
    "campKind": "Camp registration",
    "campDates": "",
    "ticketsConfirmed": false,
    "campsConfirmed": true
  },
  {
    "school": "Nebraska",
    "conference": "Big Ten",
    "ticketUrl": "https://huskers.evenue.net/events/GYM",
    "ticketKind": "Season tickets",
    "price": "$45 adult general admission; $35 youth and seniors; $60 reserved",
    "campUrl": "https://www.nebraskagymnasticscamps.com/",
    "campKind": "Camp registration",
    "campDates": "",
    "ticketsConfirmed": false,
    "campsConfirmed": true
  },
  {
    "school": "Ohio State",
    "conference": "Big Ten",
    "ticketUrl": "https://ohiostatebuckeyes.com/sports/2023/5/25/womens-gymnastics-season-tickets",
    "ticketKind": "Season tickets",
    "price": "",
    "campUrl": "https://ohiostatebuckeyes.com/sports/2021/5/13/high-performance-camps",
    "campKind": "Camp registration",
    "campDates": "",
    "ticketsConfirmed": false,
    "campsConfirmed": false
  },
  {
    "school": "Penn State",
    "conference": "Big Ten",
    "ticketUrl": "https://gopsusports.com/tickets#:~:text=Free%20Athletics%20Events%20to%20Attend-,Women's%20Gymnastics",
    "ticketKind": "Gymnastics tickets",
    "price": "Free admission",
    "campUrl": "https://gopsusports.com/girls-gymnastics-camps",
    "campKind": "Camp registration",
    "campDates": "",
    "ticketsConfirmed": false,
    "campsConfirmed": false
  },
  {
    "school": "Rutgers",
    "conference": "Big Ten",
    "ticketUrl": "https://scarletknights.evenue.net/events/GYM1",
    "ticketKind": "Season tickets",
    "price": "",
    "campUrl": "https://scarletknights.com/sports/2026/8/21/scarlet-knights-gymnastics-camps",
    "campKind": "Camp registration",
    "campDates": "",
    "ticketsConfirmed": false,
    "campsConfirmed": false
  },
  {
    "school": "UCLA",
    "conference": "Big Ten",
    "ticketUrl": "https://uclabruins.com/ucla-gymnastics-tickets",
    "ticketKind": "Season tickets",
    "price": "",
    "campUrl": "https://uclabruins.com/ucla-gymnastics-camp",
    "campKind": "Camp registration",
    "campDates": "",
    "ticketsConfirmed": true,
    "campsConfirmed": true
  },
  {
    "school": "Washington",
    "conference": "Big Ten",
    "ticketUrl": "https://gohuskies.com/news/2026/11/10/2027-uw-gymnastics-tickets-on-sale-now",
    "ticketKind": "Ticket info",
    "price": "",
    "campUrl": "https://www.washingtongymnasticscamps.com/",
    "campKind": "Camp registration",
    "campDates": "",
    "ticketsConfirmed": false,
    "campsConfirmed": true
  },
  {
    "school": "Arizona",
    "conference": "Big 12",
    "ticketUrl": "https://arizonawildcats.evenue.net/list/GYMSG",
    "ticketKind": "Gymnastics tickets",
    "price": "",
    "campUrl": "https://www.azgymcatcamp.com/",
    "campKind": "Camp registration",
    "campDates": "",
    "ticketsConfirmed": false,
    "campsConfirmed": true
  },
  {
    "school": "Arizona State",
    "conference": "Big 12",
    "ticketUrl": "https://www.sundevils.com/tickets/gymnastics",
    "ticketKind": "Gymnastics tickets",
    "price": "",
    "campUrl": "https://www.gymdevilcamp.com/",
    "campKind": "Camp registration",
    "campDates": "",
    "ticketsConfirmed": false,
    "campsConfirmed": false
  },
  {
    "school": "BYU",
    "conference": "Big 12",
    "ticketUrl": "https://tickets.byu.edu/gymnastics",
    "ticketKind": "Season tickets",
    "price": "",
    "campUrl": "https://www.byusportscamps.com/gymnastics",
    "campKind": "Camp registration",
    "campDates": "",
    "ticketsConfirmed": false,
    "campsConfirmed": false
  },
  {
    "school": "Denver",
    "conference": "Big 12",
    "ticketUrl": "https://denverpioneers.evenue.net/events/G",
    "ticketKind": "Season tickets",
    "price": "",
    "campUrl": "https://www.active.com/orgs/melissa-kutcher-gymnastics-camp-llc",
    "campKind": "Camp info",
    "campDates": "",
    "ticketsConfirmed": false,
    "campsConfirmed": false
  },
  {
    "school": "Utah",
    "conference": "Big 12",
    "ticketUrl": "https://utahtickets.com/gymnastics/",
    "ticketKind": "Gymnastics tickets",
    "price": "",
    "campUrl": "https://www.utahgymnasticscamps.com/",
    "campKind": "Camp registration",
    "campDates": "",
    "ticketsConfirmed": false,
    "campsConfirmed": true
  },
  {
    "school": "West Virginia",
    "conference": "Big 12",
    "ticketUrl": "https://wvugame.evenue.net/events/GYST",
    "ticketKind": "Season tickets",
    "price": "$45 plus fees, general admission",
    "campUrl": "",
    "campKind": "No camps",
    "campDates": "",
    "ticketsConfirmed": false,
    "campsConfirmed": false
  },
  {
    "school": "California",
    "conference": "ACC",
    "ticketUrl": "https://calbears.evenue.net/events/GWS",
    "ticketKind": "Season tickets",
    "price": "",
    "campUrl": "https://www.calsportscamps.com/gymnastics/camps/womens-gymnastics-high-performance-camp",
    "campKind": "Camp registration",
    "campDates": "",
    "ticketsConfirmed": false,
    "campsConfirmed": false
  },
  {
    "school": "Clemson",
    "conference": "ACC",
    "ticketUrl": "https://am.ticketmaster.com/clemson/clemsongymnastics",
    "ticketKind": "Season tickets",
    "price": "$150 reserved; $45 general admission",
    "campUrl": "https://www.tigergymnasticcamps.com/",
    "campKind": "Camp registration",
    "campDates": "",
    "ticketsConfirmed": false,
    "campsConfirmed": true
  },
  {
    "school": "North Carolina",
    "conference": "ACC",
    "ticketUrl": "https://goheels.evenue.net/events/WGS",
    "ticketKind": "Season tickets",
    "price": "",
    "campUrl": "https://www.tarheelgymnasticscamps.com/",
    "campKind": "Camp registration",
    "campDates": "",
    "ticketsConfirmed": false,
    "campsConfirmed": true
  },
  {
    "school": "NC State",
    "conference": "ACC",
    "ticketUrl": "https://gopack.com/sports/2025/2/4/gymnastics-ticket-information",
    "ticketKind": "Season tickets",
    "price": "",
    "campUrl": "https://www.wolfpackgymnasticscamp.com/",
    "campKind": "Camp registration",
    "campDates": "",
    "ticketsConfirmed": false,
    "campsConfirmed": true
  },
  {
    "school": "Pitt",
    "conference": "ACC",
    "ticketUrl": "https://pittsburghpanthers.evenue.net/events/GYMS",
    "ticketKind": "Season tickets",
    "price": "",
    "campUrl": "https://www.pittgymnasticscamp.com/",
    "campKind": "Camp registration",
    "campDates": "",
    "ticketsConfirmed": false,
    "campsConfirmed": true
  },
  {
    "school": "Stanford",
    "conference": "ACC",
    "ticketUrl": "https://tickets.gostanford.com/events/2027-womens-gymnastics-season-tickets-hikrzs",
    "ticketKind": "Season tickets",
    "price": "From $45",
    "campUrl": "https://stanfordwomensgymnasticscamps.totalcamps.com/",
    "campKind": "Camp registration",
    "campDates": "",
    "ticketsConfirmed": false,
    "campsConfirmed": false
  },
  {
    "school": "Boise State",
    "conference": "Pac-12",
    "ticketUrl": "https://am.ticketmaster.com/boisestateathl/buy/quickbuy?id=80f6cea8-6c8f-4981-80ec-745c22e2c89f",
    "ticketKind": "Season tickets",
    "price": "",
    "campUrl": "",
    "campKind": "No camps",
    "campDates": "",
    "ticketsConfirmed": false,
    "campsConfirmed": false
  },
  {
    "school": "Oregon State",
    "conference": "Pac-12",
    "ticketUrl": "https://osubeavers.evenue.net/events/gymnastics-season-tickets",
    "ticketKind": "Season tickets",
    "price": "",
    "campUrl": "https://osubeavers.com/sports/2023/8/15/oregon-state-gymnastics-camps",
    "campKind": "Camp registration",
    "campDates": "",
    "ticketsConfirmed": false,
    "campsConfirmed": false
  },
  {
    "school": "Southern Utah",
    "conference": "Pac-12",
    "ticketUrl": "https://www.tbirdtickets.com/event/2027-gymnastics-season-tickets-rf2z0o",
    "ticketKind": "Season tickets",
    "price": "",
    "campUrl": "https://www.scottybaumangymnasticscamp.com/register",
    "campKind": "Camp registration",
    "campDates": "",
    "ticketsConfirmed": false,
    "campsConfirmed": false
  },
  {
    "school": "Utah State",
    "conference": "Pac-12",
    "ticketUrl": "https://utahstateaggies.evenue.net/combo/G27/GS",
    "ticketKind": "Season tickets",
    "price": "",
    "campUrl": "https://www.kristinwhitegymnasticscamps.com/",
    "campKind": "Camp registration",
    "campDates": "",
    "ticketsConfirmed": false,
    "campsConfirmed": true
  },
  {
    "school": "Air Force",
    "conference": "Mountain West",
    "ticketUrl": "https://goairforcefalcons.com/sports/2022/12/8/ticketing-faq#:~:text=Cross%20Country%2C%20Gymnastics%2C%20Golf",
    "ticketKind": "Gymnastics tickets",
    "price": "Free admission",
    "campUrl": "https://goairforcefalcons.com/sports/2018/6/21/camps-gymnastics-html",
    "campKind": "Camp registration",
    "campDates": "",
    "ticketsConfirmed": false,
    "campsConfirmed": false
  },
  {
    "school": "Northern Illinois",
    "conference": "Mountain West",
    "ticketUrl": "https://niuhuskies.evenue.net/#:~:text=NIU%20does%20not%20charge%20for%20entry-,Women's%20Gymnastics",
    "ticketKind": "Gymnastics tickets",
    "price": "Free admission",
    "campUrl": "https://niugymnasticcamps.totalcamps.com/",
    "campKind": "Camp registration",
    "campDates": "",
    "ticketsConfirmed": false,
    "campsConfirmed": false
  },
  {
    "school": "San Jose State",
    "conference": "Mountain West",
    "ticketUrl": "https://sjsuspartans.com/news/2018/08/03/olympic-sport-ticket-information#:~:text=Gymnastics%20Team%20Schedule",
    "ticketKind": "Ticket info",
    "price": "",
    "campUrl": "https://www.ussportscamps.com/gymnastics/nike/spartan-gymnastics-camp-at-sjsu",
    "campKind": "Camp registration",
    "campDates": "Dec. 13, 2026 (winter clinic)",
    "ticketsConfirmed": false,
    "campsConfirmed": false
  },
  {
    "school": "UC Davis",
    "conference": "Mountain West",
    "ticketUrl": "https://ucdavisaggies.evenue.net/events/GYM",
    "ticketKind": "Gymnastics tickets",
    "price": "",
    "campUrl": "http://www.totalcamps.com/UCDAVISGYMNASTICSCAMPS",
    "campKind": "Camp registration",
    "campDates": "",
    "ticketsConfirmed": false,
    "campsConfirmed": false
  },
  {
    "school": "Ball State",
    "conference": "MAC",
    "ticketUrl": "https://ballstatesports.com/sports/2023/12/8/gymnastics-tickets",
    "ticketKind": "Season tickets",
    "price": "$32 adult; $16 youth",
    "campUrl": "https://ballstatewomensgymnasticscamps.totalcamps.com/shop/EVENT",
    "campKind": "Camp registration",
    "campDates": "",
    "ticketsConfirmed": false,
    "campsConfirmed": false
  },
  {
    "school": "Bowling Green",
    "conference": "MAC",
    "ticketUrl": "https://bgsufalcons.com/news/2026/11/6/bgsu-announces-2027-gymnastics-schedule#:~:text=Gymnastics%20tickets%20will%20go%20on%20sale",
    "ticketKind": "Ticket info",
    "price": "",
    "campUrl": "https://www.bgsugymnasticscamps.com/",
    "campKind": "Camp registration",
    "campDates": "",
    "ticketsConfirmed": false,
    "campsConfirmed": true
  },
  {
    "school": "Central Michigan",
    "conference": "MAC",
    "ticketUrl": "https://cmich.evenue.net/events/GYMSG",
    "ticketKind": "Gymnastics tickets",
    "price": "",
    "campUrl": "",
    "campKind": "No camps",
    "campDates": "",
    "ticketsConfirmed": false,
    "campsConfirmed": false
  },
  {
    "school": "Eastern Michigan",
    "conference": "MAC",
    "ticketUrl": "https://emueagles.evenue.net/list/ATH#:~:text=Admission%20for%20all%20regular%20season%20events%20are%20free-,Gymnastics",
    "ticketKind": "Gymnastics tickets",
    "price": "Free admission",
    "campUrl": "https://emugymnasticscamps.totalcamps.com/",
    "campKind": "Camp registration",
    "campDates": "",
    "ticketsConfirmed": false,
    "campsConfirmed": false
  },
  {
    "school": "Kent State",
    "conference": "MAC",
    "ticketUrl": "https://kentstatesports.com/sports/2024/12/30/gymnastics-ticket-central",
    "ticketKind": "Ticket info",
    "price": "",
    "campUrl": "https://kentstategymnasticcamps.totalcamps.com/About%20Us",
    "campKind": "Camp info",
    "campDates": "",
    "ticketsConfirmed": false,
    "campsConfirmed": false
  },
  {
    "school": "Western Michigan",
    "conference": "MAC",
    "ticketUrl": "https://wmubroncos.evenue.net/events/GYM",
    "ticketKind": "Gymnastics tickets",
    "price": "",
    "campUrl": "https://www.wmugymnasticscamps.com/",
    "campKind": "Camp registration",
    "campDates": "",
    "ticketsConfirmed": false,
    "campsConfirmed": true
  },
  {
    "school": "George Washington",
    "conference": "EAGL",
    "ticketUrl": "https://am.ticketmaster.com/gwathletics/buy/quickbuy?id=49fcb3e9-99bf-442b-8b7a-985b4719c792",
    "ticketKind": "Season tickets",
    "price": "",
    "campUrl": "",
    "campKind": "No camps",
    "campDates": "",
    "ticketsConfirmed": false,
    "campsConfirmed": false
  },
  {
    "school": "LIU",
    "conference": "EAGL",
    "ticketUrl": "https://www.liuathletics.com/news/2026/1/30/womens-gymnastics-womens-gymnastics-to-host-george-washington-in-1st-home-meet-of-2026.aspx#:~:text=Single-meet%20tickets%20available%20for%20purchase",
    "ticketKind": "Ticket info",
    "price": "$10 adult; $5 children 12 and under",
    "campUrl": "https://www.taylorcolwellgymnasticscamp.com/",
    "campKind": "Camp registration",
    "campDates": "",
    "ticketsConfirmed": false,
    "campsConfirmed": true
  },
  {
    "school": "New Hampshire",
    "conference": "EAGL",
    "ticketUrl": "https://usnh.evenue.net/events/NGYS",
    "ticketKind": "Gymnastics tickets",
    "price": "",
    "campUrl": "https://unhwildcats.com/sports/2018/1/25/unh-gymnastics-camps",
    "campKind": "Camp registration",
    "campDates": "",
    "ticketsConfirmed": false,
    "campsConfirmed": false
  },
  {
    "school": "Temple",
    "conference": "EAGL",
    "ticketUrl": "https://owlsports.com/sports/2017/1/30/additional-sports-tickets#:~:text=women's%20gymnastics%20team%20at%20McGonigle%20Hall",
    "ticketKind": "Gymnastics tickets",
    "price": "Free admission",
    "campUrl": "https://www.ussportscamps.com/gymnastics/nike/nike-gymnastics-camp-temple-university",
    "campKind": "Camp registration",
    "campDates": "June 25–26, July 23–24, and Aug. 14, 2027",
    "ticketsConfirmed": false,
    "campsConfirmed": false
  },
  {
    "school": "Towson",
    "conference": "EAGL",
    "ticketUrl": "https://am.ticketmaster.com/towson/buy/gymseason",
    "ticketKind": "Season tickets",
    "price": "",
    "campUrl": "https://www.towsongymnastics.com/",
    "campKind": "Camp registration",
    "campDates": "",
    "ticketsConfirmed": false,
    "campsConfirmed": true
  },
  {
    "school": "Alaska Anchorage",
    "conference": "MPSF",
    "ticketUrl": "https://goseawolves.com/sports/2019/7/9/student-tickets.aspx#:~:text=BASKETBALL%2C%20GYMNASTICS%20AND%20VOLLEYBALL",
    "ticketKind": "Ticket info",
    "price": "",
    "campUrl": "https://gymnastics.uaacamps.com/",
    "campKind": "Camp registration",
    "campDates": "",
    "ticketsConfirmed": false,
    "campsConfirmed": true
  },
  {
    "school": "Sacramento State",
    "conference": "MPSF",
    "ticketUrl": "https://hornettickets.evenue.net/events/GYM",
    "ticketKind": "Gymnastics tickets",
    "price": "",
    "campUrl": "",
    "campKind": "No camps",
    "campDates": "",
    "ticketsConfirmed": false,
    "campsConfirmed": false
  },
  {
    "school": "Brown",
    "conference": "GEC",
    "ticketUrl": "https://tickets.brown.edu/athletics/Online/default.asp#:~:text=Ice%20Hockey%2C%20Gymnastics",
    "ticketKind": "Gymnastics tickets",
    "price": "$13 adult balcony; $10 adult lower level; $10 youth balcony; $7 youth lower level. Faculty, staff and students free with Brown ID. On sale Dec 14",
    "campUrl": "https://www.brittanyharrisgymnasticscamps.com/",
    "campKind": "Camp registration",
    "campDates": "",
    "ticketsConfirmed": false,
    "campsConfirmed": true
  },
  {
    "school": "Cornell",
    "conference": "GEC",
    "ticketUrl": "https://cornellbigred.com/sports/2025/6/23/ticketing.aspx#:~:text=What%20Cornell%20Athletics%20sports%20offer%20free%20admission",
    "ticketKind": "Gymnastics tickets",
    "price": "Free admission",
    "campUrl": "",
    "campKind": "No camps",
    "campDates": "",
    "ticketsConfirmed": false,
    "campsConfirmed": false
  },
  {
    "school": "Penn",
    "conference": "GEC",
    "ticketUrl": "https://pennathletics.com/news/2016/6/28/5772ef74e4b0028e72363b6d_131492840639653660.aspx#:~:text=Sprint%20Football-,Gymnastics",
    "ticketKind": "Gymnastics tickets",
    "price": "Free admission",
    "campUrl": "https://www.penngymnasticscamp.com/About%20Us",
    "campKind": "Camp registration",
    "campDates": "Winter class Tuesdays, Jan. 5–Mar. 16, 2027",
    "ticketsConfirmed": false,
    "campsConfirmed": false
  },
  {
    "school": "William & Mary",
    "conference": "GEC",
    "ticketUrl": "https://tribeathletics.com/sports/2015/10/10/TICKET_1010155343.aspx#:~:text=golf%2C%20gymnastics%2C%20lacrosse",
    "ticketKind": "Gymnastics tickets",
    "price": "Free admission",
    "campUrl": "https://www.wmgirlsperformancegymnasticscamp.com/",
    "campKind": "Camp registration",
    "campDates": "",
    "ticketsConfirmed": false,
    "campsConfirmed": true
  },
  {
    "school": "Yale",
    "conference": "GEC",
    "ticketUrl": "https://yalebulldogs.com/sports/2026/9/25/yale-student-tickets.aspx#:~:text=All%20other%20sports%20are%20free%20to%20attend",
    "ticketKind": "Gymnastics tickets",
    "price": "Free admission",
    "campUrl": "https://www.bulldoggymnastics.com/",
    "campKind": "Camp registration",
    "campDates": "",
    "ticketsConfirmed": false,
    "campsConfirmed": true
  },
  {
    "school": "Illinois State",
    "conference": "MIC",
    "ticketUrl": "https://goredbirds.evenue.net/#:~:text=Regular%20season%20admission%20is%20free-,Gymnastics",
    "ticketKind": "Gymnastics tickets",
    "price": "Free admission",
    "campUrl": "https://goredbirds.com/sports/2014/4/28/GEN_camps.aspx",
    "campKind": "Camp info",
    "campDates": "",
    "ticketsConfirmed": false,
    "campsConfirmed": false
  },
  {
    "school": "SEMO",
    "conference": "MIC",
    "ticketUrl": "https://semoredhawks.com/news/2026/11/13/womens-gymnastics-gymnastics-releases-2027-schedule",
    "ticketKind": "Ticket info",
    "price": "",
    "campUrl": "https://info.abcsportscamps.com/semogymnastics",
    "campKind": "Camp info",
    "campDates": "",
    "ticketsConfirmed": false,
    "campsConfirmed": false
  }
];

const CONFERENCES = ["SEC", "Big Ten", "Big 12", "ACC", "Pac-12", "Mountain West", "MAC", "EAGL", "MPSF", "GEC", "MIC"];

const state = { tab: "tickets", query: "", conference: "All", sort: "conference" };

function esc(value) {
  return String(value).replace(/[&<>"']/g, (ch) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[ch]);
}

function slug(value) {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

function matchesQuery(program, q) {
  if (!q) return true;
  return program.school.toLowerCase().includes(q) || program.conference.toLowerCase().includes(q);
}

function visible() {
  const q = state.query.trim().toLowerCase();
  return PROGRAMS.filter((program) => {
    if (state.conference !== "All" && program.conference !== state.conference) return false;
    return matchesQuery(program, q);
  });
}

function counts() {
  const q = state.query.trim().toLowerCase();
  const tally = { All: 0 };
  for (const name of CONFERENCES) tally[name] = 0;
  for (const program of PROGRAMS) {
    if (!matchesQuery(program, q)) continue;
    tally.All += 1;
    if (tally[program.conference] != null) tally[program.conference] += 1;
  }
  return tally;
}

function groups() {
  const list = visible();
  if (state.sort === "az") {
    const sorted = list.slice().sort((a, b) => a.school.localeCompare(b.school, "en"));
    const map = new Map();
    for (const program of sorted) {
      const letter = program.school.charAt(0).toUpperCase();
      if (!map.has(letter)) map.set(letter, []);
      map.get(letter).push(program);
    }
    return Array.from(map, ([label, items]) => ({ id: "letter-" + label, label, items }));
  }
  return CONFERENCES.filter((name) => list.some((program) => program.conference === name)).map((name) => ({
    id: "conf-" + slug(name),
    label: name,
    items: list.filter((program) => program.conference === name)
  }));
}

function cardHtml(program) {
  const tickets = state.tab === "tickets";
  const head = '<article class="tc-card">' +
    '<div class="tc-card-top"><h3>' + esc(program.school) + '</h3>' +
    '<span class="tc-conf">' + esc(program.conference) + '</span></div>';
  const live = tickets ? program.ticketsConfirmed : program.campsConfirmed;
  if (!live) {
    return head +
      '<div class="tc-card-meta"></div>' +
      '<button type="button" class="tc-go is-disabled" disabled aria-disabled="true">Coming soon<span class="tc-sr"> for ' + esc(program.school) + '</span></button>' +
      '</article>';
  }
  const href = tickets ? program.ticketUrl : program.campUrl;
  const kind = tickets ? program.ticketKind : program.campKind;
  const detail = tickets ? program.price : program.campDates;
  const free = tickets && /^free admission\b/i.test(program.price);
  const info = tickets && (kind === "General page" || kind === "Ticket info");
  const season = tickets && kind === "Season tickets";
  const noCamps = !tickets && kind === "No camps";
  const campLabel = !tickets && kind === "Camp info";
  const action = free ? "Free admission" : ((info || season) ? kind : (noCamps ? "No camps" : (campLabel ? kind : (tickets ? "Buy tickets" : "Camp sign-up"))));
  const general = info || campLabel || noCamps;
  const control = noCamps
    ? '<button type="button" class="tc-go is-disabled" disabled aria-disabled="true">No camps<span class="tc-sr"> for ' + esc(program.school) + '</span></button>'
    : '<a class="tc-go" href="' + esc(href) + '" target="_blank" rel="noopener noreferrer">' + action +
      '<span class="tc-sr"> for ' + esc(program.school) + ' (opens in a new tab)</span></a>';
  return head +
    (detail ? '<p class="tc-detail">' + esc(detail) + '</p>' : '') +
    '<div class="tc-card-meta"><span class="tc-kind' + (general ? ' is-general' : '') + '">' + esc(kind) + '</span></div>' +
    control + '</article>';
}

function listHtml(grouped) {
  if (!grouped.length) {
    return '<div class="tc-empty"><h2>No programs match</h2><p>Try another conference or clear the search.</p></div>';
  }
  return grouped.map((group) =>
    '<section class="tc-group"><h2 id="' + esc(group.id) + '">' + esc(group.label) + '</h2>' +
    '<div class="tc-grid">' + group.items.map(cardHtml).join("") + '</div></section>'
  ).join("");
}

function render(opts) {
  const scroll = opts && opts.scrollTop;
  const tally = counts();
  const grouped = groups();
  const chips = document.getElementById("tc-chips");
  const names = ["All"].concat(CONFERENCES);
  const restoreConf = document.activeElement && document.activeElement.getAttribute && document.activeElement.getAttribute("data-conf");
  chips.innerHTML = names.map((name) =>
    '<button type="button" class="tc-pill" data-conf="' + esc(name) + '" aria-pressed="' +
    (state.conference === name ? "true" : "false") + '">' + esc(name) + " " + tally[name] + "</button>"
  ).join("");
  if (restoreConf) {
    const again = chips.querySelector('[data-conf="' + restoreConf.replace(/"/g, "") + '"]');
    if (again) again.focus();
  }

  document.getElementById("tc-tab-tickets").setAttribute("aria-selected", state.tab === "tickets" ? "true" : "false");
  document.getElementById("tc-tab-camps").setAttribute("aria-selected", state.tab === "camps" ? "true" : "false");
  document.getElementById("tc-tab-tickets").tabIndex = state.tab === "tickets" ? 0 : -1;
  document.getElementById("tc-tab-camps").tabIndex = state.tab === "camps" ? 0 : -1;
  document.getElementById("tc-sort-conf").setAttribute("aria-pressed", state.sort === "conference" ? "true" : "false");
  document.getElementById("tc-sort-az").setAttribute("aria-pressed", state.sort === "az" ? "true" : "false");

  const jump = document.getElementById("tc-jump");
  const jumpLabel = document.getElementById("tc-jump-label");
  if (grouped.length > 1) {
    jumpLabel.hidden = false;
    jump.innerHTML = '<option value="">Jump to\u2026</option>' + grouped.map((group) =>
      '<option value="' + esc(group.id) + '">' + esc(group.label) + "</option>"
    ).join("");
  } else {
    jumpLabel.hidden = true;
    jump.innerHTML = '<option value="">Jump to\u2026</option>';
  }

  const shown = visible().length;
  const anyConfirmed = PROGRAMS.some((program) =>
    (program.ticketsConfirmed && program.price) || (program.campsConfirmed && program.campDates)
  );
  const caution = anyConfirmed
    ? " Prices and camp dates are listed only when the official page stated them. Confirm details on the school\u2019s site before you buy or register."
    : "";
  document.getElementById("tc-note").textContent =
    "Links are added as each program confirms them. " +
    shown + " of " + PROGRAMS.length + " programs." + caution +
    " Iowa State discontinued women\u2019s gymnastics in 2026 and is not listed.";
  document.getElementById("tc-list").innerHTML = listHtml(grouped);

  if (scroll) document.getElementById("tc-scroll").scrollTop = 0;
}

function setTab(tab) {
  if (state.tab === tab) return;
  state.tab = tab;
  render();
  document.getElementById(tab === "tickets" ? "tc-tab-tickets" : "tc-tab-camps").focus();
}

function jumpTo(id) {
  const node = document.getElementById(id);
  const scroller = document.getElementById("tc-scroll");
  if (!node || !scroller) return;
  const top = node.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop - 8;
  scroller.scrollTo({ top: Math.max(0, top), behavior: "smooth" });
}

document.getElementById("tc-tab-tickets").addEventListener("click", () => setTab("tickets"));
document.getElementById("tc-tab-camps").addEventListener("click", () => setTab("camps"));
document.querySelector(".tc-tabs").addEventListener("keydown", (event) => {
  if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
  event.preventDefault();
  setTab(state.tab === "tickets" ? "camps" : "tickets");
});
document.getElementById("tc-search").addEventListener("input", (event) => {
  state.query = event.target.value;
  render({ scrollTop: true });
});
document.getElementById("tc-chips").addEventListener("click", (event) => {
  const button = event.target.closest("[data-conf]");
  if (!button) return;
  state.conference = button.getAttribute("data-conf");
  render({ scrollTop: true });
});
document.getElementById("tc-sort-conf").addEventListener("click", () => {
  if (state.sort === "conference") return;
  state.sort = "conference";
  render({ scrollTop: true });
});
document.getElementById("tc-sort-az").addEventListener("click", () => {
  if (state.sort === "az") return;
  state.sort = "az";
  render({ scrollTop: true });
});
document.getElementById("tc-jump").addEventListener("change", (event) => {
  const id = event.target.value;
  event.target.value = "";
  if (id) jumpTo(id);
});

render();
