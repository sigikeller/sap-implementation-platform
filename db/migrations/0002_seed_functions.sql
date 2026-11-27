-- Hilfsfunktion: Standard-Auswahllisten (Mapping-Regeln, Interface-Typen, Fehlerkatalog ...) fuer einen Mandanten anlegen.
-- Aufruf nach dem Anlegen eines Mandanten (mit gesetztem app.tenant_id):  SELECT seed_default_lookups('<tenant-uuid>');
CREATE OR REPLACE FUNCTION seed_default_lookups(p_tenant uuid) RETURNS void LANGUAGE plpgsql AS $$
DECLARE g1 uuid; g2 uuid; g3 uuid;
BEGIN
  INSERT INTO lookup_value(tenant_id, list_key, key, label, sort_order) VALUES
   (p_tenant,'mapping_rule','R0','R0 - System Generated (Generated in the target system like internal numbering)',0),
   (p_tenant,'mapping_rule','R1','R1 - Fill with Legacy''s system data',1),
   (p_tenant,'mapping_rule','R2','R2 - Fill with default, select value based on transformation logic',2),
   (p_tenant,'mapping_rule','R3','R3 - Manual online entry post Go-live',3),
   (p_tenant,'transformation_type','Constant','Constant',0),
   (p_tenant,'transformation_type','Mapping','Mapping',1),
   (p_tenant,'transformation_type','1:1','1:1',2),
   (p_tenant,'transformation_type','Business Rule','Business Rule',3),
   (p_tenant,'transformation_type','Enrichment','Enrichment',4),
   (p_tenant,'field_usage','R','R - Required',0),
   (p_tenant,'field_usage','S','S - Suppress',1),
   (p_tenant,'field_usage','O','O - Optional',2),
   (p_tenant,'data_classification','PII','PII',0),
   (p_tenant,'data_classification','Non-PII','Non-PII',1),
   (p_tenant,'interface_type','odata_v2','OData V2 (REST)',0),
   (p_tenant,'interface_type','odata_v4','OData V4 (REST)',1),
   (p_tenant,'interface_type','soap','WebService (SOAP)',2),
   (p_tenant,'interface_type','event_mesh','Event Mesh',3),
   (p_tenant,'interface_type','idoc','IDoc',4),
   (p_tenant,'interface_type','file','File',5),
   (p_tenant,'interface_type','connector','Connector',6),
   (p_tenant,'protocol','SFTP','SFTP',0),
   (p_tenant,'protocol','REST','REST',1),
   (p_tenant,'protocol','SOAP','SOAP',2),
   (p_tenant,'protocol','RFC','RFC/Connector',3),
   (p_tenant,'pattern','In-1','In-1 : Legacy/3rd Party API to SAP API',0),
   (p_tenant,'pattern','In-2','In-2 : Pub-Sub to SAP API',1),
   (p_tenant,'pattern','In-3','In-3 : Legacy/3rd Party File to SAP API',2),
   (p_tenant,'pattern','In-4','In-4 : Legacy/3rd Party File to SAP File',3),
   (p_tenant,'pattern','Out-1','Out-1 : SAP API to Legacy/3rd Party API',4),
   (p_tenant,'pattern','Out-2','Out-2 : SAP API to Pub-Sub',5),
   (p_tenant,'pattern','Out-3','Out-3 : SAP API to Legacy/3rd Party File',6),
   (p_tenant,'pattern','Out-4','Out-4 : SAP File to Legacy/3rd Party File',7),
   (p_tenant,'pattern','Out-5','Out-5 : Data Replication from SAP',8);

  -- Fehlerkatalog (Failure Point / Application Errors / System Errors) mit Untergruppen
  INSERT INTO lookup_value(tenant_id, list_key, key, label, sort_order) VALUES (p_tenant,'failure_point','1','Failure Point',1) RETURNING id INTO g1;
  INSERT INTO lookup_value(tenant_id, list_key, key, label, sort_order) VALUES (p_tenant,'failure_point','2','Application Errors',2) RETURNING id INTO g2;
  INSERT INTO lookup_value(tenant_id, list_key, key, label, sort_order) VALUES (p_tenant,'failure_point','3','System Errors',3) RETURNING id INTO g3;
  INSERT INTO lookup_value(tenant_id, parent_value_id, list_key, key, label, sort_order) VALUES
   (p_tenant,g1,'failure_point','1.1','Error - Source',1),
   (p_tenant,g1,'failure_point','1.2','Error - Source to Middleware',2),
   (p_tenant,g1,'failure_point','1.3','Error - Middleware (Mapping issue)',3),
   (p_tenant,g1,'failure_point','1.4','Error - Cross Reference Data',4),
   (p_tenant,g1,'failure_point','1.5','Error - Middleware to Target',5),
   (p_tenant,g1,'failure_point','1.6','Error - Target',6),
   (p_tenant,g2,'failure_point','2.1','Invalid Cost Center on line item',1),
   (p_tenant,g2,'failure_point','2.2','Provided Material is not valid',2),
   (p_tenant,g2,'failure_point','2.3','Provided Customer is not valid',3),
   (p_tenant,g2,'failure_point','2.4','File not found in specified folder',4),
   (p_tenant,g2,'failure_point','2.5','Mandatory fields are missing',5),
   (p_tenant,g2,'failure_point','2.6','Application document not posted',6),
   (p_tenant,g3,'failure_point','3.1','Batch Job abend',1),
   (p_tenant,g3,'failure_point','3.2','Interface Time Out',2),
   (p_tenant,g3,'failure_point','3.3','System Short-Dump',3),
   (p_tenant,g3,'failure_point','3.4','Memory overflow',4),
   (p_tenant,g3,'failure_point','3.5','RFC Connection error',5),
   (p_tenant,g3,'failure_point','3.6','Authorization error',6);
END $$;
