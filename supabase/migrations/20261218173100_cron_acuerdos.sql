select cron.schedule('marcial-bonif-acuerdos','* * * * *',$cron$
 select marcial_roles.ac_pedir() where exists(select 1 from marcial_roles.ac_control where id and url is not null);
$cron$);
